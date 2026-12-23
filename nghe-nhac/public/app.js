const $ = s => document.querySelector(s)
const audio = $('#audio'), seek = $('#seek'), volume = $('#volume'), shelf = $('#shelf')
const COLORS = ['#c8402a', '#d99a1c', '#1d766f', '#33477f', '#8a3a64', '#5d7a2c']
const REPEAT = { off: 'Lặp lại: tắt', all: 'Lặp lại: tất cả', one: 'Lặp lại: một bài' }

let tracks = [], order = [], current = null, dragging = false, failures = 0, uploading = false

// Bộ nhớ trình duyệt có thể bị chặn. Khi đó chỉ không nhớ thiết lập.
const store = {
  get(key) { try { return localStorage.getItem(key) } catch { return null } },
  set(key, value) { try { localStorage.setItem(key, value) } catch {} }
}
const time = t => Number.isFinite(t) ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : '0:00'
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
const color = track => COLORS[parseInt(track.id.slice(0, 6), 16) % COLORS.length]
const say = text => { $('#status').textContent = text }

function reorder() {
  order = tracks.slice()
  if ($('#shuffle').getAttribute('aria-pressed') !== 'true') return
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]]
  }
  const at = order.findIndex(t => t.id === current?.id)
  if (at > 0) order.unshift(...order.splice(at, 1))
}

function render() {
  const words = plain($('#search').value).split(/\s+/).filter(Boolean)
  const found = tracks.filter(t => words.every(w => plain(t.title + ' ' + t.artist).includes(w)))
  shelf.replaceChildren(...found.map(track => {
    const li = document.createElement('li'), button = document.createElement('button')
    const box = document.createElement('div'), title = document.createElement('strong')
    title.textContent = track.title
    box.append(title)
    if (track.artist) {
      const artist = document.createElement('span')
      artist.textContent = track.artist
      box.append(artist)
    }
    button.style.setProperty('--tape', color(track))
    button.dataset.id = track.id
    button.append(box)
    button.onclick = () => {
      if (track.id === current?.id) return toggle()
      play(track)
      if (!uploading) say(found.length + ' bài')
    }
    li.append(button)
    return li
  }))
  mark()
  if (uploading) return
  say(!tracks.length ? 'Kệ còn trống. Bấm Thêm nhạc để chọn tệp trên máy.'
    : !found.length ? 'Không có bài nào khớp.' : found.length + ' bài')
}

function mark() {
  for (const b of shelf.querySelectorAll('button')) b.toggleAttribute('aria-current', b.dataset.id === current?.id)
}

function progress(t = audio.currentTime) {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0
  const part = duration ? t / duration : 0
  $('#elapsed').textContent = time(t)
  if (!dragging) seek.value = t
  seek.setAttribute('aria-valuetext', time(t))
  $('#left').setAttribute('r', 44 - 22 * part)
  $('#right').setAttribute('r', 22 + 22 * part)
}

function choose(track) {
  current = track
  audio.src = '/api/audio/' + track.id
  seek.disabled = true
  $('#title').textContent = track.title
  $('#artist').textContent = track.artist
  $('#total').textContent = '0:00'
  document.title = track.title
  $('.deck').style.setProperty('--tape', color(track))
  store.set('track', track.id)
  progress(0)
  mark()
  if ('mediaSession' in navigator)
    navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist })
}

function start() {
  audio.play().catch(err => {
    if (err.name === 'NotAllowedError') say('Bấm Phát để nghe.')
  })
}
function play(track) { choose(track); start() }

function toggle() {
  if (!current) { if (order.length) play(order[0]) }
  else if (!audio.paused) audio.pause()
  else { if (audio.error) audio.load(); start() }
}

function step(dir, auto = false) {
  if (!order.length) return
  const at = order.findIndex(t => t.id === current?.id) + dir
  if (auto && at >= order.length && $('#repeat').dataset.mode !== 'all') return
  play(order[(at + order.length) % order.length])
}
const previous = () => {
  if (audio.currentTime > 3) audio.currentTime = 0
  else step(-1)
}

function setRepeat(mode) {
  const button = $('#repeat')
  button.dataset.mode = mode
  button.title = REPEAT[mode]
  button.setAttribute('aria-label', REPEAT[mode])
  audio.loop = mode === 'one'
  store.set('repeat', mode)
}

$('#play').onclick = toggle
$('#next').onclick = () => step(1)
$('#prev').onclick = previous
$('#shuffle').onclick = e => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'
  e.currentTarget.setAttribute('aria-pressed', on)
  store.set('shuffle', on)
  reorder()
}
$('#repeat').onclick = () => {
  const modes = Object.keys(REPEAT)
  setRepeat(modes[(modes.indexOf($('#repeat').dataset.mode) + 1) % modes.length])
}
$('#search').oninput = render
volume.oninput = () => { audio.volume = +volume.value; store.set('volume', volume.value) }
seek.oninput = () => { dragging = true; progress(+seek.value) }
seek.onchange = () => { dragging = false; audio.currentTime = +seek.value }

audio.onplay = audio.onpause = () => {
  document.body.classList.toggle('playing', !audio.paused)
  const label = audio.paused ? 'Phát' : 'Tạm dừng'
  $('#play').title = label
  $('#play').setAttribute('aria-label', label)
}
audio.onplaying = () => { failures = 0 }
audio.onloadedmetadata = () => {
  seek.max = audio.duration
  seek.disabled = !Number.isFinite(audio.duration)
  $('#total').textContent = time(audio.duration)
  progress()
}
audio.ontimeupdate = () => { if (!dragging) progress() }
audio.onended = () => step(1, true)
audio.onerror = async () => {
  const broken = current
  const wanted = !audio.paused
  document.body.classList.remove('playing')
  // Lỗi có thể do hết phiên đăng nhập. load() sẽ chuyển về trang đăng nhập nếu đúng vậy.
  if (!await load() || current !== broken) return
  say(`Không phát được "${broken.title}". Tệp có thể hỏng hoặc trình duyệt không hỗ trợ.`)
  if (wanted && ++failures < order.length) step(1, true)
}

document.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input,button')) return
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  if (!seek.disabled && e.key === 'ArrowLeft') audio.currentTime -= 5
  if (!seek.disabled && e.key === 'ArrowRight') audio.currentTime += 5
}
if ('mediaSession' in navigator) {
  for (const [name, run] of Object.entries({ play: start, pause: () => audio.pause(), nexttrack: () => step(1), previoustrack: previous }))
    navigator.mediaSession.setActionHandler(name, run)
}

async function load() {
  try {
    const res = await fetch('/api/tracks')
    if (res.status === 401) { location.href = '/login'; return false }
    if (!res.ok) throw Error()
    const data = await res.json()
    tracks = data.tracks
    $('#account').textContent = data.messages ? `Tài khoản (${data.messages})` : 'Tài khoản'
    $('#account').title = 'Đang đăng nhập: ' + data.user
    reorder()
    render()
    return true
  } catch {
    say('Không kết nối được máy chủ. Kiểm tra máy chủ còn chạy rồi tải lại trang.')
    return false
  }
}

function upload(file, label) {
  return new Promise(done => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/tracks?name=' + encodeURIComponent(file.name))
    xhr.upload.onprogress = e => say(`${label} ${file.name}: ${Math.round(100 * e.loaded / e.total)}%`)
    xhr.onload = () => {
      if (xhr.status === 401) location.href = '/login'
      if (xhr.status === 201) return done(null)
      try { done(JSON.parse(xhr.responseText).error) } catch { done('máy chủ gặp lỗi') }
    }
    xhr.onerror = () => done('mất kết nối hoặc tệp quá lớn')
    xhr.send(file)
  })
}
$('#files').onchange = async e => {
  const files = [...e.target.files], errors = []
  e.target.value = ''
  if (!files.length || uploading) return
  uploading = true
  for (const [i, file] of files.entries()) {
    const error = await upload(file, `Đang thêm ${i + 1}/${files.length}`)
    if (error) errors.push(`${file.name}: ${error}`)
  }
  uploading = false
  if (await load() && errors.length) say('Chưa thêm được:\n' + errors.join('\n'))
}

setRepeat(Object.hasOwn(REPEAT, store.get('repeat') ?? '') ? store.get('repeat') : 'off')
$('#shuffle').setAttribute('aria-pressed', store.get('shuffle') === 'true')
const saved = parseFloat(store.get('volume'))
if (saved >= 0 && saved <= 1) audio.volume = volume.value = saved
if (await load()) {
  const last = tracks.find(t => t.id === store.get('track'))
  if (last) { choose(last); reorder() }
}
