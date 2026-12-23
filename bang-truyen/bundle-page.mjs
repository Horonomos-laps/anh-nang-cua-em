const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const href = path => escape(path.split('/').map(encodeURIComponent).join('/'))

const STYLE = `
body { margin: 0; padding: 32px 20px; background: #faf8fc; color: #271d34; font: 16px/1.6 system-ui, sans-serif; }
header, main { max-width: 1200px; margin: 0 auto; }
h1 { margin: 0; font-size: 2rem; line-height: 1.25; }
h2 { margin: 0 0 12px; font-size: 1.15rem; }
h3 { margin: 0; font-size: 1.1rem; line-height: 1.35; }
h1, h2, h3, p, figcaption { overflow-wrap: anywhere; }
.meta { margin: 4px 0; color: #64576f; font-size: .875rem; }
.text { white-space: pre-wrap; }
main { display: grid; gap: 20px; align-items: start; margin-top: 28px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); }
section { display: grid; gap: 16px; }
article { padding: 18px; background: #fff; border: 1px solid #e6deeb; border-radius: 12px; }
img, video, audio { display: block; width: 100%; height: auto; margin-top: 12px; border-radius: 6px; }
audio { height: 44px; }
.comments { margin-top: 14px; padding-top: 10px; border-top: 1px solid #e6deeb; }
.comments p { margin: 6px 0; }
a { color: #55317e; }
@media print {
  body { padding: 0; background: #fff; }
  main { display: block; }
  section, article { margin-bottom: 14px; }
  article { break-inside: avoid; }
  video, audio { display: none; }
}`

function mediaBlock(p) {
  if (!p.mediaPath) return ''
  const file = href(p.mediaPath), name = escape(p.mediaPath.split('/').at(-1))
  return `<${p.kind} controls preload="metadata" src="${file}"></${p.kind}><p class="meta"><a href="${file}">${name}</a></p>`
}

function article(p, label) {
  const web = /^https?:\/\//i.test(p.link) ? `<p><a href="${escape(p.link)}" rel="noreferrer">${escape(p.link)}</a></p>` : ''
  const comments = p.comments.map(c => `<p class="text"><strong>${escape(c.pen)}</strong> ${escape(c.body)}</p>`).join('')
  return `<article lang="${escape(p.lang)}"><h3>${escape(p.title || label.untitled)}</h3>
<p class="meta">${p.number} · ${escape(p.pen)} · ${p.when} · ♥ ${p.hearts}</p>
${p.body ? `<p class="text">${escape(p.body)}</p>` : ''}${web}
${p.imagePath ? `<img src="${href(p.imagePath)}" width="${p.width}" height="${p.height}" alt="" loading="lazy">` : ''}${mediaBlock(p)}
${comments && `<div class="comments"><p class="meta">${escape(label.remarks)}</p>${comments}</div>`}</article>`
}

export function bundlePage(board, posts, label, lang) {
  const cards = list => list.map(p => article(p, label)).join('\n')
  const last = board.columns.length - 1
  const content = board.columns.length
    ? board.columns.map((name, i) => `<section><h2>${escape(name)}</h2>${cards(posts.filter(p => Math.min(p.col, last) === i))}</section>`).join('\n')
    : cards(posts)
  return `<!doctype html>
<html lang="${escape(lang)}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'">
<title>${escape(board.title)}</title>
<style>${STYLE}</style>
<header><p class="meta">${escape(board.className)}</p><h1>${escape(board.title)}</h1>${board.about ? `<p class="text">${escape(board.about)}</p>` : ''}</header>
<main>${content}</main>
</html>
`
}
