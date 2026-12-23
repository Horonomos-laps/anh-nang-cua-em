import { MIN_PASSWORD } from './auth.mjs'

const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
  .replaceAll('&#38;', '&amp;').replaceAll('&#60;', '&lt;').replaceAll('&#62;', '&gt;')
const alert = error => error ? `<p class="error" role="alert">${escape(error)}</p>` : ''
const nameField = `<label for="name">Tên đăng nhập</label>
<input id="name" name="name" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required>`
const newPassword = `<label for="password">Mật khẩu mới (ít nhất ${MIN_PASSWORD} ký tự)</label>
<input id="password" name="password" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
<label for="again">Nhập lại mật khẩu mới</label>
<input id="again" name="again" type="password" autocomplete="new-password" required>`
const current = id => `<label for="${id}">Mật khẩu hiện tại</label>
<input id="${id}" name="current" type="password" autocomplete="current-password" required>`

export const login = (error = '') => ({
  title: 'Đăng nhập',
  content: `<form method="post" action="/login">
<h1>Đăng nhập để nghe nhạc</h1>
${alert(error)}
${nameField}
<label for="password">Mật khẩu</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<button class="primary">Đăng nhập</button>
<nav class="links"><a href="/recover">Quên mật khẩu</a><a href="/support">Nhờ hỗ trợ</a></nav>
</form>`
})

export const recover = (error = '') => ({
  title: 'Khôi phục tài khoản',
  content: `<form method="post" action="/recover">
<h1>Khôi phục tài khoản</h1>
<p class="note">Dùng mã khôi phục bạn nhận được khi tạo tài khoản.</p>
${alert(error)}
${nameField}
<label for="code">Mã khôi phục</label>
<input id="code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required>
${newPassword}
<button class="primary">Đổi mật khẩu</button>
<nav class="links"><a href="/login">Đăng nhập</a><a href="/support">Mất mã khôi phục</a></nav>
</form>`
})

export const newCode = (code, title) => ({
  title,
  content: `<section>
<h1>${title}</h1>
<p>Cất mã này ở nơi an toàn. Mã chỉ hiện một lần và mã cũ không còn dùng được.</p>
<p class="code">${code}</p>
<a class="button" href="/">Đã cất mã, vào nghe nhạc</a>
</section>`
})

export const support = (error = '') => ({
  title: 'Hỗ trợ',
  content: `<form method="post" action="/support">
<h1>Nhờ hỗ trợ</h1>
<p class="note">Đừng gửi mật khẩu hay mã khôi phục ở đây.</p>
${alert(error)}
<label for="contact">Email hoặc số điện thoại để trả lời bạn</label>
<input id="contact" name="contact" maxlength="120" required>
<label for="message">Bạn cần giúp gì?</label>
<textarea id="message" name="message" maxlength="2000" required></textarea>
<button class="primary">Gửi</button>
<nav class="links"><a href="/">Quay lại</a></nav>
</form>`
})

export const supportSent = () => ({
  title: 'Đã gửi',
  content: `<section><h1>Đã gửi yêu cầu</h1>
<p>Chủ trang sẽ trả lời theo cách liên hệ bạn để lại.</p>
<a class="button" href="/">Quay lại</a></section>`
})

export const account = (name, owner, error = '', done = '') => ({
  title: 'Tài khoản',
  content: `<section>
<h1>Tài khoản ${escape(name)}</h1>
${alert(error)}${done && `<p role="status">${escape(done)}</p>`}
<a class="button" href="/">Về kệ băng</a>
${owner ? '<a class="button" href="/inbox">Hộp thư hỗ trợ</a>' : '<a class="button" href="/support">Nhờ hỗ trợ</a>'}
<form method="post" action="/account/password">
<h2>Đổi mật khẩu</h2>
${current('current')}
${newPassword}
<button class="primary">Đổi mật khẩu</button>
</form>
<form method="post" action="/account/code">
<h2>Tạo mã khôi phục mới</h2>
${current('confirm')}
<button class="primary">Tạo mã mới</button>
</form>
</section>`
})

export const inbox = messages => ({
  title: 'Hộp thư hỗ trợ',
  content: `<section>
<h1>Hộp thư hỗ trợ</h1>
<a class="button" href="/account">Về tài khoản</a>
${messages.length ? messages.toReversed().map(([id, m]) => `<article class="message">
<strong>${escape(m.contact)}</strong><br><small>${new Date(m.at).toLocaleString('vi-VN')}</small>
<p>${escape(m.text)}</p>
<form method="post" action="/inbox"><input type="hidden" name="id" value="${escape(id)}"><button class="button">Xóa tin</button></form>
</article>`).join('') : '<p>Chưa có tin nào.</p>'}
</section>`
})
