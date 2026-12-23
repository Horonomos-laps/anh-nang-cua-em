import qrcode from './qrcode.js'
import { LANG_NAMES, WORDS } from './words.js'

const COLORS = ['kem', 'suong', 'hong', 'la', 'tim', 'dem']
const app = document.getElementById('app')
const classId = /^\/lop\/(\d+)$/.exec(location.pathname)?.[1]
const slug = /^\/b\/([\w-]+)$/.exec(location.pathname)?.[1]
// Bộ nhớ trình duyệt có thể bị chặn. Khi đó chỉ không nhớ lựa chọn.
const store = {
  get(key) { try { return localStorage.getItem(key) } catch { return null } },
  set(key, value) { try { localStorage.setItem(key, value) } catch {} }
}
let ui = [store.get('ui'), ...navigator.languages.map(l => l.slice(0, 2))].find(l => Object.hasOwn(WORDS, l ?? '')) ?? 'en'
const t = (key, n) => (WORDS[ui][key] ?? key).replace('{n}', n)

// Mọi chữ của học sinh đi qua textContent, không bao giờ thành HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue
    if (key in node && key !== 'list') node[key] = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false))
  return node
}
function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}
const HEART = 'M12 20.5S3.5 15.5 3.5 9.3A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.5 2.4C20.5 15.5 12 20.5 12 20.5z'
const DOTS = 'M5 12h.01M12 12h.01M19 12h.01'
const GLOBE = 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c3 2.6 4 5.7 4 9s-1 6.4-4 9c-3-2.6-4-5.7-4-9s1-6.4 4-9z'
// Nút bấm mở danh sách chọn. id giúp danh sách vẫn mở khi bảng tự vẽ lại.
function menu(id, label, button, items, current, choose) {
  const box = el('details', { className: 'menu', id }, el('summary', { 'aria-label': label, title: label }, button),
    el('div', {}, items.map(([value, text]) => el('button', {
      type: 'button', 'aria-pressed': String(value === current), onclick: () => { box.open = false; choose(value) }
    }, text))))
  // Đẩy danh sách vào trong màn hình khi nút nằm sát mép.
  box.ontoggle = () => {
    const list = box.lastChild
    list.style.translate = ''
    const { left, right } = list.getBoundingClientRect()
    if (box.open) list.style.translate = `${left < 8 ? 8 - left : Math.min(0, innerWidth - 8 - right)}px`
  }
  return box
}
addEventListener('click', e => { for (const box of document.querySelectorAll('.menu[open]')) if (!box.contains(e.target)) box.open = false })
addEventListener('keydown', e => {
  const box = document.querySelector('.menu[open]')
  if (e.key === 'Escape' && box) { box.open = false; box.firstChild.focus() }
})
let toastTimer
function toast(text) {
  const box = document.getElementById('toast')
  // Khi có hộp thoại đang mở, phần ngoài hộp thoại bị che.
  ;(document.querySelector('dialog[open]') ?? document.body).append(box)
  box.textContent = text
  box.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => box.classList.remove('on'), 5000)
}
async function call(method, path, body) {
  let res
  try {
    res = await fetch('/api' + path, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  } catch { throw Error('e_net') }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(Error(data.error ?? 'e_server'), { status: res.status })
  return data
}
const attempt = work => async () => { try { await work() } catch (err) { toast(t(err.message)) } }

function openDialog(className, ...children) {
  const dialog = el('dialog', { className }, el('div', { className: 'box' }, children))
  dialog.onclose = () => { document.body.append(document.getElementById('toast')); dialog.remove() }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
function ask(question, label, work) {
  const dialog = openDialog('edit', el('h2', {}, question), el('div', { className: 'row' },
    el('button', { className: 'btn main', onclick: attempt(async () => { await work(); dialog.close() }) }, label),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('cancel'))))
}
// Biểu mẫu trong hộp thoại: khóa nút khi đang gửi, giữ nguyên chữ đã gõ khi có lỗi.
function openForm(title, fields, submitLabel, submit, extra) {
  const error = el('p', { className: 'error', hidden: true, role: 'alert' })
  const button = el('button', { className: 'btn main' }, submitLabel)
  const form = el('form', { className: 'box', noValidate: true }, el('h2', {}, title), fields, error,
    el('div', { className: 'row' }, button, el('button', { type: 'button', className: 'btn', onclick: () => dialog.close() }, t('cancel')), extra?.(() => dialog)))
  const dialog = el('dialog', { className: 'edit' }, form)
  let dirty = false
  form.oninput = () => { dirty = true }
  // Bấm Esc khi đã viết dở thì hỏi bằng cách yêu cầu bấm Hủy, để không mất bài.
  dialog.oncancel = e => { if (dirty) e.preventDefault() }
  dialog.onclose = () => { document.body.append(document.getElementById('toast')); dialog.remove() }
  form.onsubmit = async e => {
    e.preventDefault()
    button.disabled = true
    button.textContent = t('sending')
    try {
      await submit(new FormData(form))
      dialog.close()
    } catch (err) {
      error.textContent = t(err.message)
      error.hidden = false
      error.scrollIntoView({ block: 'nearest' })
    }
    button.disabled = false
    button.textContent = submitLabel
  }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
const field = (label, input, help) => el('label', {}, label, input, help && el('small', {}, help))
const swatches = (legend, name, items, chosen) => el('fieldset', {}, el('legend', {}, legend),
  el('div', { className: 'swatches' }, items.map(([value, className], i) =>
    el('span', { className: 'swatch ' + className }, el('input', { type: 'radio', name, value, defaultChecked: value === chosen, 'aria-label': `${legend} ${i + 1}` })))))
const check = (name, label, checked, help) => el('label', { className: 'check' }, el('input', { type: 'checkbox', name, defaultChecked: checked }), label, help && el('small', {}, help))
let font = store.get('font') === 'tay' ? 'tay' : 'thuong'
document.documentElement.dataset.font = font
// Hai lựa chọn của riêng từng người: ngôn ngữ giao diện và kiểu chữ.
const languagePicker = again => el('div', { className: 'row' },
  menu('ngon-ngu', LANG_NAMES[ui], icon(GLOBE), Object.keys(WORDS).map(code => [code, LANG_NAMES[code]]), ui,
    code => { ui = code; store.set('ui', ui); again() }),
  menu('kieu-chu', t('font'), 'Aa', [['tay', t('fontHand')], ['thuong', t('fontPlain')]], font,
    key => { font = key; store.set('font', font); document.documentElement.dataset.font = font; again() }))

function boardForm(board, done, inClass) {
  const b = board ?? { title: '', about: '', color: 'kem', columns: [], review: false, open: true, comments: true, public: false }
  openForm(board ? t('settings') : t('newBoard'), [
    field(t('boardTitle'), el('input', { className: 'field', name: 'title', maxLength: 100, value: b.title })),
    field(t('about'), el('textarea', { className: 'field', name: 'about', maxLength: 400, value: b.about })),
    swatches(t('color'), 'color', COLORS.map(c => [c, c]), b.color),
    field(t('columns'), el('textarea', { className: 'field', name: 'columns', value: b.columns.join('\n') }), t('columnsHelp')),
    check('review', t('review'), b.review, t('reviewHelp')),
    check('public', t('public'), b.public, t('publicHelp')),
    check('comments', t('comments'), b.comments, t('commentsHelp')),
    board && check('open', t('open'), b.open)
  ], board ? t('save') : t('create'), async data => {
    const value = {
      title: data.get('title'), about: data.get('about'), color: data.get('color'), columns: data.get('columns').split('\n'),
      review: data.has('review'), comments: data.has('comments'), public: data.has('public'), open: !board || data.has('open')
    }
    done(await call(board ? 'PUT' : 'POST', board ? '/boards/' + board.slug : `/classes/${inClass}/boards`, value))
  }, board && (dialog => el('button', {
    type: 'button', className: 'btn bad',
    onclick: () => ask(t('removeBoardAsk'), t('removeBoard'), async () => { await call('DELETE', '/boards/' + board.slug); dialog().close(); location.href = '/lop/' + state.class.id })
  }, t('removeBoard'))))
}

const input = props => el('input', { className: 'field', required: true, ...props })
const loginFields = () => [
  field(t('name'), input({ name: 'name', autocomplete: 'username', autocapitalize: 'none', maxLength: 40 })),
  field(t('password'), input({ name: 'password', type: 'password', autocomplete: 'current-password' }))
]
const logIn = form => call('POST', '/login', { name: form.get('name'), password: form.get('password') })
const passwordForm = () => openForm(t('changePassword'), [
  field(t('oldPassword'), input({ name: 'password', type: 'password', autocomplete: 'current-password' })),
  field(t('newPassword'), input({ name: 'next', type: 'password', autocomplete: 'new-password' }), t('newPasswordHelp'))
], t('save'), async form => {
  await call('POST', '/password', { password: form.get('password'), next: form.get('next') })
  setTimeout(() => toast(t('saved')))
})

/* Tài khoản học sinh, chỉ giáo viên mở được */
function handout({ created, joined, taken }) {
  const list = created.map(s => `${s.name}\t${s.password}`).join('\n')
  const area = el('textarea', { className: 'field tall', readOnly: true, value: list, 'aria-label': t('handout') })
  const dialog = openDialog('edit', el('h2', {}, t('handout')), joined.length > 0 && el('p', {}, t('joined', joined.join(', '))),
    taken.length > 0 && el('p', {}, t('taken', taken.join(', '))),
    created.length > 0 && [el('p', {}, t('handoutHelp')), area], el('div', { className: 'row' },
      created.length > 0 && el('button', { className: 'btn main', onclick: async () => { try { await navigator.clipboard.writeText(list); toast(t('copiedList')) } catch { area.select() } } }, t('copyList')),
      el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
  // Mật khẩu chỉ hiện một lần, nên Esc không đóng hộp thoại này.
  dialog.oncancel = e => e.preventDefault()
}
// Có lớp thì quản lý học sinh của lớp đó, không có thì xem mọi tài khoản.
const students = cls => attempt(async () => {
  const list = el('ul', { className: 'people' })
  async function load() {
    const all = (await call('GET', '/students')).students, shown = cls ? all.filter(s => s.classes.some(c => c.id === cls.id)) : all
    list.replaceChildren(...shown.length ? shown.map(s => el('li', {}, el('span', {}, el('b', {}, s.name), ' · ', t('count', s.posts), !cls && ' · ' + (s.classes.map(c => c.name).join(', ') || t('noClassYet'))), el('div', { className: 'do' },
      el('button', { onclick: () => ask(t('resetAsk', s.name), t('reset'), async () => handout(await call('POST', `/students/${encodeURIComponent(s.name)}/password`))) }, t('reset')),
      cls ? el('button', { onclick: () => ask(t('outClassAsk', s.name), t('outClass'), async () => { await call('DELETE', `/classes/${cls.id}/students/${encodeURIComponent(s.name)}`); await load() }) }, t('outClass'))
        : el('button', { onclick: () => ask(t('removeStudentAsk', s.name), t('removeStudent'), async () => { await call('DELETE', '/students/' + encodeURIComponent(s.name)); await load() }) }, t('removeStudent')))))
      : [el('li', {}, t('noStudents'))])
  }
  await load()
  const dialog = openDialog('edit', el('h2', {}, cls ? `${t('students')} · ${cls.name}` : t('allStudents')), el('div', { className: 'row' },
    cls && el('button', { className: 'btn main', onclick: () => openForm(t('addStudents'), [field(t('name'), el('textarea', { className: 'field tall', name: 'names', autocapitalize: 'none', spellcheck: false }), t('addHelp'))],
      t('makeAccounts'), async form => {
        const result = await call('POST', `/classes/${cls.id}/students`, { names: form.get('names').split('\n') })
        await load()
        handout(result)
      }) }, t('addStudents')),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))), list)
})

function classForm(cls, done) {
  openForm(t(cls ? 'editClass' : 'newClass'), [
    field(t('className'), el('input', { className: 'field', name: 'name', maxLength: 80, value: cls?.name ?? '' })),
    cls && check('archived', t('archive'), cls.archived, t('archiveHelp'))
  ], t(cls ? 'save' : 'newClass'), async form =>
    done(await call(cls ? 'PUT' : 'POST', '/classes' + (cls ? '/' + cls.id : ''), { name: form.get('name'), archived: form.has('archived') })),
  cls && (() => el('button', {
    type: 'button', className: 'btn bad',
    onclick: () => ask(t('removeClassAsk'), t('removeClass'), async () => { await call('DELETE', '/classes/' + cls.id); location.href = '/' })
  }, t('removeClass'))))
}

/* Đăng nhập, trang chủ, trang lớp */
function loginPage(again) {
  document.title = t('app')
  const error = el('p', { className: 'error', hidden: true, role: 'alert' })
  app.replaceChildren(el('main', { className: 'home' }, languagePicker(() => loginPage(again)), el('form', {
    className: 'enter',
    onsubmit: async e => {
      e.preventDefault()
      try {
        await logIn(new FormData(e.target))
        again()
      } catch (err) { error.textContent = t(err.message); error.hidden = false }
    }
  }, el('h1', {}, t('login')), error, loginFields(), el('button', { className: 'btn main' }, t('go')), el('p', {}, t('student')))))
}
// Lỗi khi mở trang: chưa đăng nhập thì mời đăng nhập, còn lại thì báo và cho đường về.
function failed(err, again) {
  document.documentElement.lang = ui
  if (err.status === 401) return loginPage(again)
  app.replaceChildren(el('main', { className: 'home' }, el('p', { className: 'note' }, t(err.message)), el('a', { className: 'btn', href: '/' }, t('home'))))
}
const signOut = attempt(async () => { await call('POST', '/logout'); location.href = '/' })
const tiles = items => el('ul', { className: 'boards' }, items)
const waitingTag = n => n > 0 && el('span', { className: 'tag' }, t('waiting', n))

async function home() {
  let data
  try { data = await call('GET', '/home') } catch (err) { return failed(err, home) }
  document.documentElement.lang = ui
  document.title = t('app')
  const teacher = data.user.role === 'gv'
  app.replaceChildren(el('main', { className: 'home' },
    el('header', { className: 'top' }, el('div', {}, el('h1', {}, el('span', {}, t('home'))), el('p', {}, t('account', data.user.name))), el('div', { className: 'row' },
      teacher && el('button', { className: 'btn main', onclick: () => classForm(null, c => { location.href = '/lop/' + c.id }) }, t('newClass')),
      teacher && el('button', { className: 'btn', onclick: students() }, t('allStudents')), languagePicker(home),
      el('button', { className: 'btn quiet', onclick: passwordForm }, t('changePassword')), el('button', { className: 'btn quiet', onclick: signOut }, t('logout')))),
    data.classes.length ? tiles(data.classes.map(c => el('li', {}, el('a', { href: '/lop/' + c.id, className: c.archived ? 'old' : 'class' }, el('strong', {}, c.name),
      el('span', {}, c.archived && el('span', { className: 'tag' }, t('archived')), waitingTag(c.waiting), el('span', { className: 'line' }, [t('boardCount', c.boards), teacher && t('studentCount', c.students)].filter(Boolean).join(' · ')))))))
      : el('p', { className: 'note' }, t(teacher ? 'noClasses' : 'noClasses2'))))
}

async function classPage() {
  let data
  try { data = await call('GET', '/classes/' + classId) } catch (err) { return failed(err, classPage) }
  const teacher = data.user.role === 'gv', cls = data.class
  document.documentElement.lang = ui
  document.title = cls.name
  app.replaceChildren(el('main', { className: 'home' },
    el('header', { className: 'top' }, el('div', {}, el('a', { href: '/' }, t('home')), el('h1', {}, el('span', {}, cls.name)), cls.archived && el('span', { className: 'tag' }, t('archived'))), el('div', { className: 'row' },
      teacher && !cls.archived && el('button', { className: 'btn main', onclick: () => boardForm(null, b => { location.href = '/b/' + b.slug }, cls.id) }, t('newBoard')),
      teacher && el('button', { className: 'btn', onclick: students(cls) }, t('students')),
      teacher && el('button', { className: 'btn', onclick: () => classForm(cls, classPage) }, t('editClass')), languagePicker(classPage),
      el('button', { className: 'btn quiet', onclick: signOut }, t('logout')))),
    data.boards.length ? tiles(data.boards.map(b => el('li', {}, el('a', { href: '/b/' + b.slug, className: b.color }, el('strong', {}, b.title), el('span', {}, waitingTag(b.waiting), el('span', { className: 'line' }, t('count', b.posts)))))))
      : el('p', { className: 'note' }, t(teacher ? 'noBoards' : 'noBoards2'))))
}

/* Bảng */
let state = null, filter = 'all'

// Thu nhỏ và vẽ lại ảnh ngay trên máy học sinh: nhẹ hơn, và bỏ luôn vị trí GPS.
async function shrink(file) {
  let bitmap
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { throw Error('e_image') }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', .85)
}

// Khách chỉ xem. Đăng nhập ngay trên bảng rồi làm tiếp việc đang định làm.
function withUser(work) {
  if (state.user) return work()
  openForm(t('login'), [loginFields(), el('small', {}, t('student'))], t('go'), async form => {
    await logIn(form)
    await refresh()
    if (!state.member) throw Error('e_notMember')
    setTimeout(work)
  })
}

function postForm(post) {
  const { board } = state
  const p = post ?? { title: '', body: '', pen: store.get('pen:' + state.user.name) ?? '', lang: store.get('lang') ?? '', link: '', paper: 0, col: 0, image: null }
  let picture // undefined: giữ nguyên, null: bỏ ảnh, chuỗi: ảnh mới
  const preview = el('div'), pick = el('span')
  const showPicture = src => {
    preview.replaceChildren(...src ? [el('img', { src, alt: '' })] : [])
    pick.textContent = src ? t('changePicture') : t('picture')
    drop.hidden = !src
  }
  const drop = el('button', { type: 'button', className: 'btn', onclick: () => { picture = null; showPicture(null) } }, t('dropPicture'))
  const file = el('input', {
    type: 'file', accept: 'image/*', onchange: async () => {
      const [chosen] = file.files
      file.value = ''
      if (!chosen) return
      try { picture = await shrink(chosen); showPicture(picture) } catch (err) { toast(t(err.message)) }
    }
  })
  showPicture(p.image?.src)
  openForm(post ? t('edit') : t('write'), [
    field(t('lang'), el('select', { className: 'field', name: 'lang' }, el('option', { value: '' }, t('chooseLang')),
      Object.entries(LANG_NAMES).map(([code, name]) => el('option', { value: code, selected: code === p.lang }, name)))),
    field(t('title'), el('input', { className: 'field', name: 'title', dir: 'auto', maxLength: 120, value: p.title })),
    field(t('body'), el('textarea', { className: 'field tall', name: 'body', dir: 'auto', maxLength: 10000, value: p.body })),
    preview, el('div', { className: 'row' }, el('label', { className: 'btn pick' }, pick, file), drop),
    el('div', { className: 'two' },
      field(t('pen'), el('input', { className: 'field', name: 'pen', dir: 'auto', maxLength: 40, autocomplete: 'off', value: p.pen }), t('penHelp')),
      board.columns.length ? field(t('column'), el('select', { className: 'field', name: 'col' }, board.columns.map((name, i) => el('option', { value: i, selected: i === p.col }, name)))) : null),
    field(t('link'), el('input', { className: 'field', name: 'link', inputMode: 'url', maxLength: 500, autocomplete: 'off', value: p.link })),
    swatches(t('paper'), 'paper', [0, 1, 2, 3, 4, 5].map(i => [String(i), 'p' + i]), String(p.paper)),
    !state.teacher && el('small', {}, t(board.review ? 'afterReview' : 'atOnce'))
  ], post ? t('save') : t('send'), async data => {
    const value = {
      lang: data.get('lang'), title: data.get('title'), body: data.get('body'), pen: data.get('pen'), link: data.get('link'),
      paper: +data.get('paper'), col: +(data.get('col') ?? 0), image: picture && picture.slice(picture.indexOf(',') + 1)
    }
    const result = await call(post ? 'PUT' : 'POST', post ? '/posts/' + post.id : `/boards/${slug}/posts`, value)
    store.set('pen:' + state.user.name, value.pen)
    store.set('lang', value.lang)
    await refresh()
    setTimeout(() => toast(post ? t('saved') : t(result.approved ? 'sent' : 'sentReview')))
  })
}

const linkLine = p => p.link && el('a', { className: 'link', href: p.link, target: '_blank', rel: 'noopener noreferrer nofollow' }, new URL(p.link).hostname)
let reading = null // bài đang mở và cách tải lại bình luận của nó
function commentBox(p) {
  const list = el('ul', { className: 'people' })
  const load = async () => {
    const { comments } = await call('GET', `/posts/${p.id}/comments`)
    list.replaceChildren(...comments.length ? comments.map(c => el('li', {}, el('b', { dir: 'auto' }, c.pen), c.author && el('small', {}, ' · ' + t('account', c.author)),
      el('p', { className: 'words', dir: 'auto' }, c.body),
      c.edit && el('div', { className: 'do' }, el('button', { onclick: () => ask(t('removeCommentAsk'), t('remove'), async () => { await call('DELETE', '/comments/' + c.id); await load() }) }, t('remove')))))
      : [el('li', {}, t('noComments'))])
  }
  // Khách đăng nhập xong thì mở lại bài để có ô viết.
  const form = !state.user ? el('button', { className: 'btn', onclick: () => withUser(() => { document.querySelector('dialog.read')?.close(); readPost(p) }) }, t('comment'))
    : el('form', {
      className: 'say', noValidate: true, onsubmit: async e => {
        e.preventDefault()
        const data = new FormData(form), button = form.querySelector('button')
        button.disabled = true
        try {
          await call('POST', `/posts/${p.id}/comments`, { body: data.get('body'), pen: data.get('pen') })
          store.set('pen:' + state.user.name, data.get('pen'))
          form.elements.body.value = ''
          await load()
        } catch (err) { toast(t(err.message)) }
        button.disabled = false
      }
    }, field(t('comment'), el('textarea', { className: 'field', name: 'body', dir: 'auto', maxLength: 500 })),
    field(t('pen'), el('input', { className: 'field', name: 'pen', dir: 'auto', maxLength: 40, autocomplete: 'off', value: store.get('pen:' + state.user.name) ?? '' }), t('penHelp')),
    el('div', {}, el('button', { className: 'btn main' }, t('send'))))
  const canSay = state.teacher || (state.board.open && state.board.comments && (state.member || !state.user))
  return { load, node: el('section', { className: 'comments' }, el('h3', {}, t('comments')), list, canSay && form) }
}
/* Dịch tự động: máy chủ dịch nếu có khóa Google, không thì nhờ trình duyệt dịch ngay trên máy. */
let target = store.get('dich') // null: chưa chọn, '': không dịch
const done = new Map(), failedKeys = new Set(), originals = new Set(), engines = new Map()
const goal = () => target ?? (state.translate ? ui : '')
const keyOf = p => [p.id, goal(), p.lang, p.title, p.body].join('|')
const wants = p => goal() && p.lang !== goal() && (p.title || p.body)
// Bài như người xem đang thấy: bản dịch nếu có, không thì bản gốc.
function view(p) {
  const found = wants(p) && !originals.has(p.id) && done.get(keyOf(p))
  return found ? { ...p, ...found, lang: goal() } : p
}
const translatedLine = p => wants(p) && done.has(keyOf(p)) && el('p', { className: 'from' }, !originals.has(p.id) && t('translated', LANG_NAMES[p.lang]) + ' · ',
  el('button', { type: 'button', onclick: () => { originals.has(p.id) ? originals.delete(p.id) : originals.add(p.id); drawBoard(); if (reading?.id === p.id) { document.querySelector('dialog.read').close(); readPost(p) } } },
    t(originals.has(p.id) ? 'showTranslated' : 'original')))
// Trình duyệt chỉ cho tải gói ngôn ngữ ngay sau một cú bấm, nên lỗi không được nhớ lại ở đây.
function engine(from, to) {
  const key = from + '|' + to
  if (!engines.has(key)) {
    const pair = { sourceLanguage: from, targetLanguage: to }
    engines.set(key, (async () => {
      if (from === 'other' || await Translator.availability(pair) === 'unavailable') throw Error('e_trLang')
      return Translator.create(pair)
    })())
    engines.get(key).catch(() => engines.delete(key))
  }
  return engines.get(key)
}
async function translateOne(p, to) {
  if (state.translate) return call('POST', `/posts/${p.id}/translation/${to}`)
  const tool = await engine(p.lang, to)
  // Dịch từng dòng để giữ nguyên cách xuống dòng của bài.
  const each = async text => {
    const lines = []
    for (const line of text.split('\n')) lines.push(line.trim() ? await tool.translate(line) : '')
    return lines.join('\n')
  }
  return { title: await each(p.title), body: await each(p.body) }
}
let translatingNow = false
async function translateAll() {
  if (translatingNow || !goal()) return
  if (!state.translate && !('Translator' in self)) return
  translatingNow = true
  const missing = new Set()
  let other = ''
  const next = () => state.posts.find(p => wants(p) && !done.has(keyOf(p)) && !failedKeys.has(keyOf(p)) && !busy.has(keyOf(p)))
  const busy = new Set()
  const worker = async () => {
    for (let p; (p = next());) {
      const key = keyOf(p), to = goal()
      busy.add(key)
      try {
        done.set(key, await translateOne(p, to))
        redraw()
      } catch (err) {
        failedKeys.add(key)
        if (err.message === 'e_trLang') missing.add(LANG_NAMES[p.lang])
        else other = err.message.startsWith('e_') ? err.message : 'e_tr'
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  translatingNow = false
  if (other) toast(t(other))
  else if (missing.size) toast(t('e_trLang', [...missing].join(', ')))
}
let redrawTimer
function redraw() {
  clearTimeout(redrawTimer)
  redrawTimer = setTimeout(() => { if (composing) waitingDraw = true; else drawBoard() }, 120)
}
const translateMenu = () => menu('dich', t('translate'), goal() ? `${t('translate')}: ${LANG_NAMES[goal()]}` : t('translate'),
  [['', t('noTranslate')], ...Object.entries(LANG_NAMES).filter(([code]) => code !== 'other')], goal(), key => {
    if (key && !state.translate && !('Translator' in self)) return toast(t('e_trNone'))
    target = key
    store.set('dich', key)
    failedKeys.clear()
    originals.clear()
    // Gọi ngay trong cú bấm để trình duyệt cho phép tải gói ngôn ngữ.
    if (key && !state.translate) for (const from of new Set(state.posts.filter(wants).map(p => p.lang))) engine(from, key).catch(() => {})
    drawBoard()
  })

function readPost(raw) {
  const p = view(raw)
  const talk = p.approved && (state.board.comments || p.comments > 0) ? commentBox(p) : null
  const dialog = openDialog('read p' + p.paper, p.image && el('img', { src: p.image.src, alt: '', width: p.image.width, height: p.image.height }),
    el('h2', { lang: p.lang, dir: 'auto' }, p.title || t('noTitle')), p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body), translatedLine(raw), linkLine(p),
    el('p', {}, `${p.pen} · ${LANG_NAMES[raw.lang]}`), talk?.node, el('div', {}, el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
  // Mở từ đầu bài, không nhảy xuống ô bình luận.
  dialog.tabIndex = -1
  dialog.focus()
  dialog.scrollTop = 0
  if (!talk) return
  attempt(talk.load)()
  reading = talk
  talk.id = p.id
  dialog.addEventListener('close', () => { if (reading === talk) reading = null })
}
function card(raw) {
  const p = view(raw)
  const act = (path, method = 'POST') => attempt(async () => { await call(method, `/posts/${p.id}${path}`); await refresh() })
  const text = p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body)
  const node = el('article', { className: 'card p' + p.paper, 'data-id': p.id },
    p.image && el('img', { src: p.image.src, alt: '', width: p.image.width, height: p.image.height, loading: 'lazy', onclick: () => readPost(raw) }),
    el('div', { className: 'in' },
      !p.approved && el('span', { className: 'tag' }, t('pending')), p.pinned && el('span', { className: 'tag' }, t('pinned')),
      p.title && el('h3', { lang: p.lang, dir: 'auto' }, p.title), text,
      text && el('button', { className: 'more', hidden: true, onclick: () => readPost(raw) }, t('more')), translatedLine(raw), linkLine(p),
      el('div', { className: 'by' }, el('span', {}, el('b', { dir: 'auto' }, p.pen), ' · ', LANG_NAMES[raw.lang], p.author && el('small', {}, el('br'), t('account', p.author))),
        p.approved && el('button', { className: 'heart', 'aria-pressed': String(p.loved), 'aria-label': `${t('love')} (${p.hearts})`, onclick: () => withUser(act('/heart')) }, icon(HEART), p.hearts || ''))),
    (p.edit || (p.approved && (state.board.comments || p.comments > 0))) && el('div', { className: 'do' },
      p.approved && (state.board.comments || p.comments > 0) && el('button', { onclick: () => readPost(raw) }, t('comments') + (p.comments ? ` (${p.comments})` : '')),
      state.teacher && !p.approved && el('button', { className: 'ok', onclick: act('/approve') }, t('approve')),
      p.edit && el('button', { onclick: () => postForm(raw) }, t('edit')),
      state.teacher && p.approved && el('button', { onclick: act('/pin') }, t(p.pinned ? 'unpin' : 'pin')),
      p.edit && el('button', { onclick: () => ask(t('removeAsk'), t('remove'), async () => { await call('DELETE', '/posts/' + p.id); await refresh() }) }, t('remove'))))
  return node
}

function shareBoard() {
  const url = location.origin + '/b/' + slug
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  const box = el('div', { className: 'qr' })
  box.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 })
  const input = el('input', { className: 'field', readOnly: true, value: url, 'aria-label': t('share'), onfocus: () => input.select() })
  const dialog = openDialog('edit', el('h2', {}, t('share')), box, input, el('p', {}, t('shareHelp')), el('div', { className: 'row' },
    el('button', { className: 'btn main', onclick: async () => { try { await navigator.clipboard.writeText(url); toast(t('copied')) } catch { input.focus() } } }, t('copy')),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
}

// Trình chiếu từng bài, dùng phím mũi tên hoặc hai nút.
function slideshow(posts) {
  if (!posts.length) return toast(t('nothing'))
  let at = 0
  const stage = el('div', { className: 'stage' }), count = el('span')
  const go = step => {
    at = Math.max(0, Math.min(posts.length - 1, at + step))
    const raw = posts[at], p = view(raw)
    stage.replaceChildren(...[p.image && el('img', { src: p.image.src, alt: '' }), el('div', {}, p.title && el('h2', { lang: p.lang, dir: 'auto' }, p.title),
      p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body), el('p', {}, `${p.pen} · ${LANG_NAMES[raw.lang]}`, p !== raw && ` · ${t('translated', LANG_NAMES[raw.lang])}`))].filter(Boolean))
    stage.scrollTop = 0
    dialog.className = 'slides p' + p.paper
    count.textContent = `${at + 1} / ${posts.length}`
    back.disabled = at === 0
    next.disabled = at === posts.length - 1
    // Nút vừa bị khóa thì mất tiêu điểm, phím mũi tên sẽ không còn tác dụng.
    if (!dialog.contains(document.activeElement) || document.activeElement.disabled) dialog.focus()
  }
  const back = el('button', { className: 'btn', onclick: () => go(-1) }, t('prev')), next = el('button', { className: 'btn', onclick: () => go(1) }, t('next'))
  const dialog = openDialog('slides', stage, el('div', { className: 'row' }, back, count, next, el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
  dialog.tabIndex = -1
  dialog.focus()
  dialog.onkeydown = e => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1) }
  go(0)
}
async function printBoard() {
  // Ảnh tải chậm phải xong trước khi in.
  const images = [...document.querySelectorAll('.card img')]
  for (const img of images) img.loading = 'eager'
  await Promise.all(images.map(img => img.decode().catch(() => {})))
  print()
}
const copyBoard = attempt(async () => {
  const classes = (await call('GET', '/home')).classes.filter(c => !c.archived)
  openForm(t('copyBoard'), [field(t('className'), el('select', { className: 'field', name: 'class' }, classes.map(c => el('option', { value: c.id }, c.name))), t('copyBoardHelp'))],
    t('makeCopy'), async form => { location.href = '/b/' + (await call('POST', `/boards/${slug}/copy`, { class: +form.get('class') })).slug })
})

// Tìm bằng cách ẩn thẻ, không vẽ lại, để không làm hỏng bộ gõ tiếng Việt và tiếng Hàn.
let query = '', composing = false, waitingDraw = false
const plain = s => s.normalize('NFC').toLowerCase()
function applySearch() {
  const words = plain(query).split(/\s+/).filter(Boolean)
  let left = 0
  for (const p of state.posts) {
    const node = document.querySelector(`.card[data-id="${p.id}"]`)
    if (!node) continue
    const all = plain([p.title, p.body, p.pen, view(p).title, view(p).body].join(' '))
    node.hidden = !words.every(w => all.includes(w))
    if (!node.hidden) left++
  }
  const none = document.getElementById('khong-thay')
  none.hidden = !words.length || left > 0
}

let lanes = 0
const laneCount = () => Math.max(1, Math.min(6, Math.floor((innerWidth - 32) / 290)))
function drawBoard() {
  waitingDraw = false
  const { board, user, teacher, member, posts } = state
  document.documentElement.lang = ui
  document.title = board.title
  // Vẽ lại vẫn giữ nút đang chọn, để người dùng bàn phím không bị mất chỗ.
  const focused = document.activeElement?.closest?.('.card'), order = focused && [...focused.querySelectorAll('button')].indexOf(document.activeElement)
  const typing = document.activeElement?.id === 'tim' && document.activeElement.selectionStart
  const scrolled = document.querySelector('.wall.cols')?.scrollLeft
  const waiting = posts.filter(p => !p.approved).length
  const codes = Object.keys(LANG_NAMES).filter(code => posts.some(p => p.lang === code))
  if (filter === 'waiting' ? !(teacher && waiting) : !codes.includes(filter)) filter = 'all'
  const shown = posts.filter(p => filter === 'all' || (filter === 'waiting' ? !p.approved : p.lang === filter))
  lanes = laneCount()
  const columns = board.columns.length
  const wall = el('div', { className: 'wall' + (columns ? ' cols' : '') },
    Array.from({ length: columns || lanes }, (_, i) => el('section', { className: 'lane' }, columns ? el('h2', {}, board.columns[i]) : null)))
  wall.style.setProperty('--n', lanes)
  const canPost = teacher || (board.open && (member || !user)), pick = key => { filter = key; drawBoard() }
  const opened = document.querySelector('.menu[open]')?.id
  app.replaceChildren(el('main', { className: 'board ' + board.color },
    el('header', { className: 'top' }, el('div', {}, el('h1', {}, el('span', {}, board.title)), board.about && el('p', {}, board.about)), el('div', { className: 'row' },
      state.class && el('a', { className: 'btn quiet', href: '/lop/' + state.class.id }, state.class.name),
      el('button', { className: 'btn', onclick: shareBoard }, t('share')),
      teacher && el('button', { className: 'btn', onclick: () => boardForm(board, refresh) }, t('settings')), languagePicker(drawBoard),
      menu('them', t('more2'), icon(DOTS), [['show', t('show')], ['print', t('print')], ...teacher ? [['copy', t('copyBoard')]] : []], null,
        key => ({ show: () => slideshow(shown.filter(p => p.approved)), print: printBoard, copy: copyBoard })[key]()),
      user ? el('button', { className: 'btn quiet', title: user.name, onclick: attempt(async () => { await call('POST', '/logout'); location.reload() }) }, t('logout'))
        : el('button', { className: 'btn quiet', onclick: () => withUser(() => {}) }, t('login')))),
    el('div', { className: 'filter' },
      posts.length > 0 && el('input', {
        id: 'tim', type: 'search', className: 'field', placeholder: t('search'), 'aria-label': t('search'), value: query, oninput: e => { query = e.target.value; applySearch() },
        oncompositionstart: () => { composing = true }, oncompositionend: () => { composing = false; if (waitingDraw) drawBoard() }
      }),
      codes.length > 1 && menu('loc', t('postLang'), `${t('postLang')}: ${LANG_NAMES[filter] ?? t('all')}`, [['all', t('all')], ...codes.map(c => [c, LANG_NAMES[c]])], filter, pick),
      posts.length > 0 && translateMenu(),
      teacher && waiting > 0 && el('button', { className: 'btn', 'aria-pressed': String(filter === 'waiting'), onclick: () => pick(filter === 'waiting' ? 'all' : 'waiting') }, `${t('onlyWaiting')} (${waiting})`)),
    !board.open && el('p', { className: 'note' }, t('closed')),
    !shown.length && el('p', { className: 'note' }, t(posts.length ? 'nothing' : canPost ? 'empty' : 'emptyClosed')),
    el('p', { className: 'note', id: 'khong-thay', hidden: true }, t('nothing')),
    wall, canPost && el('button', { className: 'add', onclick: () => withUser(() => postForm()) }, '+ ' + t('write'))))
  const sections = [...wall.children], heights = sections.map(() => 0)
  for (const p of shown) {
    const node = card(p)
    // Xếp vào cột đang thấp nhất, bài mới luôn ở gần đầu bảng.
    const to = columns ? p.col : heights.indexOf(Math.min(...heights))
    sections[to].append(node)
    const text = node.querySelector('.text')
    if (text && text.scrollHeight > text.clientHeight + 2) node.querySelector('.more').hidden = false
    heights[to] += node.offsetHeight + 16
  }
  if (opened && document.getElementById(opened)) document.getElementById(opened).open = true
  applySearch()
  translateAll()
  if (typing !== false && typing !== undefined && typing !== null) { const box = document.getElementById('tim'); box?.focus({ preventScroll: true }); box?.setSelectionRange(typing, typing) }
  if (scrolled) wall.scrollLeft = scrolled
  if (focused) document.querySelector(`.card[data-id="${focused.dataset.id}"]`)?.querySelectorAll('button')[order]?.focus({ preventScroll: true })
}
let latest = 0
async function refresh() {
  const turn = ++latest
  const data = await call('GET', '/boards/' + slug)
  if (turn !== latest) return
  state = data
  if (composing) waitingDraw = true
  else drawBoard()
  reading?.load().catch(() => {})
}
async function startBoard() {
  try { await refresh() } catch (err) { return failed(err, startBoard) }
  const live = new EventSource(`/api/boards/${slug}/live`)
  let lost = false, soon
  const update = () => {
    clearTimeout(soon)
    soon = setTimeout(() => refresh().catch(err => { if (err.status) { live.close(); location.reload() } }), 150)
  }
  live.onmessage = update
  live.onopen = () => { if (lost) { lost = false; update() } }
  live.onerror = () => { if (!lost) { lost = true; toast(t('offline')) } }
  // Phông tải xong thì chiều cao thẻ đổi, nên xếp lại cột.
  document.fonts.addEventListener('loadingdone', () => { if (composing) waitingDraw = true; else drawBoard() })
  addEventListener('resize', () => { if (laneCount() !== lanes) drawBoard() })
}

if (slug) startBoard()
else if (classId) classPage()
else home()
