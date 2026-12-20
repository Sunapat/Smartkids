/* SmartKids shared client: API helper, nav/footer, toast, escaping */
const SK = {
  user: null,
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  async api(url, method = 'GET', body) {
    const r = await fetch('/api' + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  },
  stars: n => n == null ? '<span class="muted small">No rating yet</span>'
    : `<span class="stars" aria-label="Rating ${n} out of 5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span> <span class="small muted">${n}</span>`,
  thumb(c) {
    const t = [...c.category].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3;
    return `<div class="thumb t${t}">${c.image_url ? `<img src="${SK.esc(c.image_url)}" alt="" onerror="this.remove()">` : ''}<b>${SK.esc(c.name[0])}</b></div>`;
  },
  baht: n => n === 0 ? 'Free' : '฿' + Number(n).toLocaleString(),
  toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
  },
  async logout() { await SK.api('/auth/logout', 'POST'); location.href = '/'; },
};

(async function chrome() {
  const page = document.body.dataset.page || '';
  try { SK.user = (await SK.api('/auth/me')).user; } catch { SK.user = null; }
  const u = SK.user, link = (href, label, key) => `<a href="${href}" class="${page === key ? 'on' : ''}">${label}</a>`;
  const nav = document.createElement('header');
  nav.className = 'nav glass-bar'; nav.id = 'nav';
  nav.innerHTML = `<nav class="nav-in" aria-label="Main">
    <a class="brand" href="/" aria-label="SmartKids home"><img src="/assets/logo.png" alt="SmartKids"></a>
    <div class="links">${link('/', 'Home', 'home')}${link('/search.html', 'Courses', 'search')}${link('/members.html', 'Team', 'members')}${u && u.role === 'admin' ? link('/admin.html', 'Dashboard', 'admin') : ''}</div>
    <div class="tools">
      <label class="nav-search"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input id="navSearch" type="search" placeholder="Search" aria-label="Search courses"></label>
      ${u ? `<span class="hello">${SK.esc(u.firstName)}</span><button class="btn btn-ghost btn-sm" id="logoutBtn">Log out</button>`
          : `<a class="btn btn-primary btn-sm" href="/login.html">Log in</a>`}
      <button class="btn btn-ghost btn-sm burger" id="burger" aria-label="Menu" aria-expanded="false">Menu</button>
    </div></nav>`;
  document.body.prepend(nav);
  const foot = document.createElement('footer');
  foot.className = 'footer';
  foot.innerHTML = `<div class="wrap"><div><p><strong style="color:var(--text)">SmartKids</strong></p><p>For inquiries, contact the admin: Tel xxx-xxx-xxxx</p><p>Every day, 10:00 AM to 8:00 PM.</p></div>
    <div><a href="/search.html">Courses</a><a href="/members.html">Team members</a><a href="/login.html">Log in or register</a><a href="/admin-login.html">Admin</a></div></div>`;
  document.body.append(foot);
  document.getElementById('navSearch').addEventListener('keydown', e => { if (e.key === 'Enter') location.href = '/search.html?q=' + encodeURIComponent(e.target.value); });
  document.getElementById('logoutBtn')?.addEventListener('click', SK.logout);
  const b = document.getElementById('burger'); b.onclick = () => { const o = nav.classList.toggle('open'); b.setAttribute('aria-expanded', o); };
  document.dispatchEvent(new Event('sk:ready'));
})();
