const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
const db = new Database(process.env.SMARTKIDS_DB || path.join(__dirname, 'data', 'smartkids.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  dob TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) <= 50),
  instructor TEXT NOT NULL CHECK (length(instructor) <= 50),
  price INTEGER NOT NULL CHECK (price >= 0),
  release_date TEXT,
  category TEXT NOT NULL CHECK (length(category) <= 20),
  rating REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  chapters TEXT NOT NULL DEFAULT '' CHECK (length(chapters) <= 500),
  image_url TEXT UNIQUE CHECK (image_url IS NULL OR length(image_url) <= 200),
  perfect_for TEXT NOT NULL DEFAULT '' CHECK (length(perfect_for) <= 500),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// ---- seed ----
if (db.prepare('SELECT COUNT(*) n FROM users').get().n === 0) {
  const user = process.env.ADMIN_USER || 'admin';
  if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_PASS) {
    console.error('Set ADMIN_PASS before the first start when NODE_ENV=production.');
    process.exit(1);
  }
  const pass = process.env.ADMIN_PASS || 'admin1234';
  db.prepare(`INSERT INTO users (first_name,last_name,username,email,password_hash,role)
              VALUES ('Admin','SmartKids',?,?,?, 'admin')`)
    .run(user, `${user}@smartkids.local`, bcrypt.hashSync(pass, 12));
  console.log(process.env.ADMIN_PASS
    ? `Seeded admin account: ${user}`
    : `Seeded development admin account: ${user} / ${pass}. Set ADMIN_USER and ADMIN_PASS to change it.`);
}
if (db.prepare('SELECT COUNT(*) n FROM courses').get().n === 0) {
  const ins = db.prepare(`INSERT INTO courses
    (id,name,instructor,price,release_date,category,rating,description,chapters,perfect_for)
    VALUES (@id,@name,@instructor,@price,@release_date,@category,@rating,@description,@chapters,@perfect_for)`);
  const O = 'Prof. Otter';
  [
    { id:'M11345', name:'Mathematics', instructor:O, price:2990, release_date:'2026-01-10', category:'Mathematics', rating:5,
      description:"Maximize your A-Level Math score with Prof. Otter's crash course: 10 key chapters, focused lessons and high-frequency exam questions.",
      chapters:'Sets\nMathematical Logic\nReal Numbers\nRelations and Functions\nExponential and Logarithmic Functions\nMatrices\nCounting Principles and Probability\nSequences and Series\nCalculus\nStatistics and Probability Distributions',
      perfect_for:'M6 students preparing for A-Level Math 1 who are short on time.' },
    { id:'P11345', name:'Physics', instructor:O, price:2290, release_date:'2026-02-01', category:'Science', rating:4,
      description:'From mechanics to electromagnetism: clear explanations, diagrams and exam-style questions for A-Level Physics.',
      chapters:'Mechanics\nWaves\nThermodynamics\nElectricity\nMagnetism\nModern Physics', perfect_for:'Students who want a clear route through the whole Physics syllabus.' },
    { id:'C0345', name:'Chemistry', instructor:O, price:2290, release_date:'2026-02-15', category:'Science', rating:4,
      description:'Atomic structure, bonding and organic reactions, with mnemonics, visuals and exam walkthroughs.',
      chapters:'Atomic Structure\nBonding\nStoichiometry\nAcids and Bases\nOrganic Chemistry', perfect_for:'Students who find Chemistry easy to forget and hard to apply.' },
    { id:'B11001', name:'Biology', instructor:O, price:2290, release_date:'2026-03-01', category:'Science', rating:5,
      description:'From cells to ecosystems: complex Biology topics broken into simple, memorable concepts.',
      chapters:'Cells\nGenetics\nEvolution\nHuman Systems\nEcology', perfect_for:'Students aiming for medicine, science and health programmes.' },
    { id:'E10001', name:'English', instructor:O, price:1890, release_date:'2026-03-20', category:'Language', rating:5,
      description:'Reading, writing, grammar and vocabulary strategies for the TGAT English component.',
      chapters:'Reading Comprehension\nGrammar\nVocabulary\nWriting', perfect_for:'Students preparing for TGAT English.' },
  ].forEach(c => ins.run(c));
}
module.exports = db;
