const isProduction = process.env.NODE_ENV === 'production';
const SECRET = process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-secret-change-me');
if (isProduction && SECRET.length < 32) {
  console.error('Set JWT_SECRET to a random string of at least 32 characters when NODE_ENV=production.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) console.warn('JWT_SECRET is not set: using a development secret.');

const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const db = require('./db');
const app = express();
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- helpers ---------- */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);
const publicUser = u => ({ id: u.id, username: u.username, firstName: u.first_name, lastName: u.last_name, role: u.role });
function issue(res, u) {
  const token = jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '2h' });
  res.cookie('token', token, { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 2 * 3600 * 1000 });
}
function readUser(req) {
  try {
    const p = jwt.verify(req.cookies.token, SECRET);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(p.id) || null;
  } catch { return null; }
}
const requireAuth = (req, res, next) => { req.user = readUser(req); req.user ? next() : res.status(401).json({ error: 'Please log in.' }); };
const requireAdmin = (req, res, next) => requireAuth(req, res, () =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access only.' }));

const hits = new Map(); // tiny login rate limiter: 10 tries / 15 min / IP
function limit(req, res, next) {
  const now = Date.now(), k = req.ip, h = (hits.get(k) || []).filter(t => now - t < 900000);
  if (h.length >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  h.push(now); hits.set(k, h); next();
}

/* ---------- auth ---------- */
app.post('/api/auth/register', limit, (req, res) => {
  const b = req.body || {}, t = k => String(b[k] ?? '').trim();
  const first = t('firstName'), last = t('lastName'), username = t('username'), email = t('email'), dob = t('dob'), pw = String(b.password ?? '');
  if (!first || !last || first.length > 50 || last.length > 50) return res.status(400).json({ error: 'Enter your first and last name.' });
  if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) return res.status(400).json({ error: 'Username must be 3-30 letters, numbers or underscores.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return res.status(400).json({ error: 'Date of birth must be YYYY-MM-DD.' });
  if (pw.length < 8 || pw.length > 72) return res.status(400).json({ error: 'Password must be 8-72 characters.' });
  try {
    const r = db.prepare('INSERT INTO users (first_name,last_name,username,email,dob,password_hash) VALUES (?,?,?,?,?,?)')
      .run(first, last, username, email, dob || null, bcrypt.hashSync(pw, 12));
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    issue(res, u); res.status(201).json({ user: publicUser(u) });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'That username or email is already registered.' });
    console.error(e); res.status(500).json({ error: 'Could not create the account.' });
  }
});

function login(adminOnly) {
  return (req, res) => {
    const id = String(req.body?.username ?? '').trim(), pw = String(req.body?.password ?? '');
    const u = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(id, id);
    const ok = bcrypt.compareSync(pw, u ? u.password_hash : DUMMY_HASH); // same cost whether or not the user exists
    if (!u || !ok || (adminOnly && u.role !== 'admin')) return res.status(401).json({ error: 'Wrong username or password.' });
    issue(res, u); res.json({ user: publicUser(u) });
  };
}
app.post('/api/auth/login', limit, login(false));
app.post('/api/auth/admin-login', limit, login(true));
app.post('/api/auth/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }); });
app.get('/api/auth/me', (req, res) => { const u = readUser(req); res.json({ user: u ? publicUser(u) : null }); });

/* ---------- courses ---------- */
function clean(b) {
  const s = (k, max, req) => {
    const v = String(b[k] ?? '').trim();
    if (req && !v) throw `${k} is required.`;
    if (v.length > max) throw `${k} must be at most ${max} characters.`;
    return v;
  };
  const price = Number(b.price);
  if (!Number.isInteger(price) || price < 0) throw 'Price must be a whole number of baht (0 or more).';
  let rating = null;
  if (b.rating !== '' && b.rating != null) {
    rating = Math.round(Number(b.rating) * 10) / 10;
    if (!(rating >= 0 && rating <= 5)) throw 'Rating must be between 0.0 and 5.0.';
  }
  const date = String(b.release_date ?? '').trim();
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw 'Release date must be YYYY-MM-DD.';
  const img = s('image_url', 200);
  if (img && !/^https?:\/\//i.test(img) && !img.startsWith('/')) throw 'Image URL must start with http(s):// or /.';
  return { name: s('name', 50, 1), instructor: s('instructor', 50, 1), price, release_date: date || null, category: s('category', 20, 1),
    rating, description: s('description', 200), chapters: s('chapters', 500), image_url: img || null, perfect_for: s('perfect_for', 500) };
}
const run = (res, fn) => {
  try { fn(); } catch (e) {
    if (typeof e === 'string') return res.status(400).json({ error: e });
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'That image URL is already used by another course.' });
    console.error(e); res.status(500).json({ error: 'Server error.' });
  }
};

app.get('/api/courses', (req, res) => {
  const { q, category, rating, price } = req.query, w = [], p = [];
  if (q) { w.push('name LIKE ?'); p.push(`%${String(q).trim()}%`); }
  if (category) { w.push('category = ?'); p.push(category); }
  if (rating) { w.push('rating >= ?'); p.push(Number(rating) || 0); }
  if (price === 'free') w.push('price = 0'); else if (price === 'paid') w.push('price > 0');
  res.json(db.prepare(`SELECT * FROM courses ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY rating DESC, name`).all(...p));
});
app.get('/api/categories', (req, res) => res.json(db.prepare('SELECT DISTINCT category FROM courses ORDER BY category').all().map(r => r.category)));
app.get('/api/stats', (req, res) => res.json({
  courses: db.prepare('SELECT COUNT(*) n FROM courses').get().n,
  students: db.prepare("SELECT COUNT(*) n FROM users WHERE role='student'").get().n,
  categories: db.prepare('SELECT COUNT(DISTINCT category) n FROM courses').get().n,
  rating: Math.round((db.prepare('SELECT AVG(rating) a FROM courses WHERE rating IS NOT NULL').get().a || 0) * 10) / 10,
}));
app.get('/api/courses/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.id);
  c ? res.json(c) : res.status(404).json({ error: 'Course not found.' });
});
app.post('/api/courses', requireAdmin, (req, res) => run(res, () => {
  const c = clean(req.body || {});
  let id; do { id = c.name[0].toUpperCase() + String(Math.floor(10000 + Math.random() * 90000)); }
  while (db.prepare('SELECT 1 FROM courses WHERE id = ?').get(id));
  db.prepare(`INSERT INTO courses (id,name,instructor,price,release_date,category,rating,description,chapters,image_url,perfect_for)
    VALUES (@id,@name,@instructor,@price,@release_date,@category,@rating,@description,@chapters,@image_url,@perfect_for)`).run({ id, ...c });
  res.status(201).json(db.prepare('SELECT * FROM courses WHERE id = ?').get(id));
}));
app.put('/api/courses/:id', requireAdmin, (req, res) => run(res, () => {
  if (!db.prepare('SELECT 1 FROM courses WHERE id = ?').get(req.params.id)) return res.status(404).json({ error: 'Course not found.' });
  const c = clean(req.body || {});
  db.prepare(`UPDATE courses SET name=@name,instructor=@instructor,price=@price,release_date=@release_date,category=@category,
    rating=@rating,description=@description,chapters=@chapters,image_url=@image_url,perfect_for=@perfect_for WHERE id=@id`).run({ id: req.params.id, ...c });
  res.json(db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.id));
}));
app.delete('/api/courses/:id', requireAdmin, (req, res) => {
  const r = db.prepare('DELETE FROM courses WHERE id = ?').run(req.params.id);
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Course not found.' });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SmartKids running at http://localhost:${PORT}`));
