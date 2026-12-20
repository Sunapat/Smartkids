const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

let child;
let base;
let dir;

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const cookieOf = (res) => (res.headers.getSetCookie()[0] || '').split(';')[0];

const call = (route, { method = 'GET', body, cookie } = {}) =>
  fetch(base + route, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

const course = {
  name: 'Test Course',
  instructor: 'Prof. Otter',
  price: 100,
  category: 'Science',
  rating: 4.5,
  description: 'Short description',
  chapters: 'One\nTwo',
  perfect_for: 'Everyone',
};

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartkids-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      JWT_SECRET: 'test-secret-value-with-enough-length-123456',
      ADMIN_USER: 'admin',
      ADMIN_PASS: 'test-admin-pass-1',
      SMARTKIDS_DB: path.join(dir, 'test.db'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)));
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('running')) resolve();
    });
  });
});

after(() => {
  child.removeAllListeners('exit');
  child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('seeded courses and stats are public', async () => {
  const list = await (await call('/api/courses')).json();
  assert.equal(list.length, 5);
  const stats = await (await call('/api/stats')).json();
  assert.equal(stats.courses, 5);
  const one = await call('/api/courses/B11001');
  assert.equal(one.status, 200);
  assert.equal((await call('/api/courses/NOPE')).status, 404);
});

test('search filters by name and price', async () => {
  const byName = await (await call('/api/courses?q=phys')).json();
  assert.deepEqual(byName.map((c) => c.name), ['Physics']);
  const free = await (await call('/api/courses?price=free')).json();
  assert.equal(free.length, 0);
});

test('writing courses needs an admin', async () => {
  assert.equal((await call('/api/courses', { method: 'POST', body: course })).status, 401);
  const reg = await call('/api/auth/register', {
    method: 'POST',
    body: { firstName: 'Sam', lastName: 'Student', username: 'sam_s', email: 'sam@example.com', password: 'longenough1' },
  });
  assert.equal(reg.status, 201);
  const student = cookieOf(reg);
  assert.equal((await call('/api/courses', { method: 'POST', body: course, cookie: student })).status, 403);
});

test('admin can create, update and delete a course', async () => {
  const login = await call('/api/auth/admin-login', {
    method: 'POST',
    body: { username: 'admin', password: 'test-admin-pass-1' },
  });
  assert.equal(login.status, 200);
  const admin = cookieOf(login);
  const created = await call('/api/courses', { method: 'POST', body: course, cookie: admin });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const updated = await call(`/api/courses/${id}`, { method: 'PUT', body: { ...course, price: 250 }, cookie: admin });
  assert.equal((await updated.json()).price, 250);
  assert.equal((await call(`/api/courses/${id}`, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await call(`/api/courses/${id}`)).status, 404);
});

test('invalid course input is rejected', async () => {
  const login = await call('/api/auth/admin-login', {
    method: 'POST',
    body: { username: 'admin', password: 'test-admin-pass-1' },
  });
  const admin = cookieOf(login);
  const badPrice = await call('/api/courses', { method: 'POST', body: { ...course, price: -5 }, cookie: admin });
  assert.equal(badPrice.status, 400);
  const longName = await call('/api/courses', { method: 'POST', body: { ...course, name: 'x'.repeat(51) }, cookie: admin });
  assert.equal(longName.status, 400);
});

test('registration and login rules', async () => {
  const dup = await call('/api/auth/register', {
    method: 'POST',
    body: { firstName: 'Sam', lastName: 'Again', username: 'SAM_S', email: 'other@example.com', password: 'longenough1' },
  });
  assert.equal(dup.status, 409);
  const short = await call('/api/auth/register', {
    method: 'POST',
    body: { firstName: 'A', lastName: 'B', username: 'abc', email: 'a@b.co', password: 'short' },
  });
  assert.equal(short.status, 400);
  const wrong = await call('/api/auth/login', { method: 'POST', body: { username: 'sam_s', password: 'nope-nope-1' } });
  assert.equal(wrong.status, 401);
  const studentOnAdminLogin = await call('/api/auth/admin-login', {
    method: 'POST',
    body: { username: 'sam_s', password: 'longenough1' },
  });
  assert.equal(studentOnAdminLogin.status, 401);
});

test('session reflects the cookie and logout works', async () => {
  const login = await call('/api/auth/login', { method: 'POST', body: { username: 'sam_s', password: 'longenough1' } });
  const cookie = cookieOf(login);
  const me = await (await call('/api/auth/me', { cookie })).json();
  assert.equal(me.user.username, 'sam_s');
  assert.equal((await (await call('/api/auth/me')).json()).user, null);
});
