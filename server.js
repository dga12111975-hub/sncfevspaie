'use strict';
/*
 * Planning EVS : serveur sans dépendance externe (Node 22.13 ou plus).
 * Comptes e-mail + mot de passe, rôles utilisateur / administrateur,
 * données séparées par compte, base SQLite dans ./data/evs.db.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const scrypt = promisify(crypto.scrypt);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'evs.db');
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP === '1';
const SESSION_MS = 30 * 24 * 3600 * 1000;
const MIN_PW = 10;

const DEFAULT_CONFIG = {
  base: 2089.83,
  rates: { repas: 21.1, panier: 16.23, astA: 19.84, astB: 98.19, hs: 4.65, sortie: 11.93, ta: 4.86, tb: 10.38,
           agttx: 13.81, manoeuvre: 1.02, n: 35, nuitsup: 10.8, complete: 72.28, vesa: 40 }
};
const DAY_NUM = ['j', 'panier', 'n', 'repas', 'ta', 'tb', 'astA', 'astB', 'agttx', 'pa', 'tc', 'rn', 'vesa'];
const PAY_NUM = ['base', 'hs', 'sortie', 'manoeuvre', 'nuitsup', 'complete', 'prime', 'tax'];

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', created TEXT NOT NULL, last_login TEXT);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS year_data(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, year INTEGER NOT NULL,
  body TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY(user_id, year));
CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

/* ---------- mots de passe ---------- */
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return 'scrypt1$' + salt.toString('base64') + '$' + key.toString('base64');
}
async function verifyPassword(pw, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt1') return false;
  const salt = Buffer.from(parts[1], 'base64');
  const want = Buffer.from(parts[2], 'base64');
  const got = await scrypt(pw, salt, want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(got, want);
}
let DUMMY_HASH = '';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const cleanEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const validEmail = (e) => e.length <= 254 && EMAIL_RE.test(e);
const validPw = (p) => typeof p === 'string' && p.length >= MIN_PW && p.length <= 200;
const nowIso = () => new Date().toISOString();

/* ---------- sessions ---------- */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(sha(token), userId, Date.now() + SESSION_MS);
  return token;
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function sessionUser(req) {
  const tok = parseCookies(req).evs_session;
  if (!tok) return null;
  const h = sha(tok);
  const row = db.prepare(`SELECT u.id,u.email,u.role,s.token AS tok FROM sessions s JOIN users u ON u.id=s.user_id
                          WHERE s.token=? AND s.expires>?`).get(h, Date.now());
  return row || null;
}
function isSecure(req) {
  return COOKIE_SECURE || (TRUST_PROXY && String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https');
}
function setCookie(res, req, token, maxAgeSec) {
  res.setHeader('Set-Cookie', `evs_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}` + (isSecure(req) ? '; Secure' : ''));
}
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now()), 3600e3).unref();

/* ---------- limitation des essais de connexion ---------- */
const attempts = new Map();
function clientIp(req) {
  if (TRUST_PROXY) {
    const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (f) return f;
  }
  return req.socket.remoteAddress || '?';
}
function tooMany(key, max) {
  const t = Date.now();
  let a = attempts.get(key);
  if (!a || a.reset < t) { a = { n: 0, reset: t + 15 * 60e3 }; attempts.set(key, a); }
  return a.n >= max;
}
function addFail(key) { const a = attempts.get(key); if (a) a.n++; }
setInterval(() => { const t = Date.now(); for (const [k, a] of attempts) if (a.reset < t) attempts.delete(k); }, 600e3).unref();

/* ---------- HTTP ---------- */
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { ...SEC_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
const fail = (status, error) => Object.assign(new Error(error), { status });
function readJson(req, limit = 1000000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(fail(413, 'Requête trop volumineuse.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (v === null || typeof v !== 'object' || Array.isArray(v)) throw 0;
        resolve(v);
      } catch { reject(fail(400, 'Requête invalide.')); }
    });
    req.on('error', reject);
  });
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7;

function cleanYear(year, b) {
  if (!isObj(b.days) || !isObj(b.pay)) throw fail(400, 'Données invalides.');
  const days = {};
  for (const [k, e] of Object.entries(b.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || Number(k.slice(0, 4)) !== year || !isObj(e)) continue;
    const o = {};
    if (typeof e.code === 'string') o.code = e.code.slice(0, 12);
    if (typeof e.com === 'string') o.com = e.com.slice(0, 200);
    for (const f of DAY_NUM) if (isNum(e[f])) o[f] = e[f];
    days[k] = o;
  }
  const pay = {};
  for (const [k, e] of Object.entries(b.pay)) {
    const m = /^(\d{4})-(\d{1,2})$/.exec(k);
    if (!m || Number(m[1]) !== year || Number(m[2]) > 11 || !isObj(e)) continue;
    const o = {};
    for (const f of PAY_NUM) if (isNum(e[f])) o[f] = e[f];
    pay[k] = o;
  }
  return { days, pay };
}
function getConfig() {
  const r = db.prepare("SELECT value FROM config WHERE key='main'").get();
  if (!r) return DEFAULT_CONFIG;
  try {
    const c = JSON.parse(r.value);
    return { base: isNum(c.base) ? c.base : DEFAULT_CONFIG.base, rates: { ...DEFAULT_CONFIG.rates, ...(c.rates || {}) } };
  } catch { return DEFAULT_CONFIG; }
}
const adminCount = () => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin'").get().n;
const publicUser = (u) => ({ id: u.id, email: u.email, role: u.role, created: u.created, last_login: u.last_login });

async function handleApi(req, res, url) {
  const method = req.method;
  const p = url.pathname;

  if (method !== 'GET' && method !== 'HEAD') {
    if (req.headers['x-requested-with'] !== 'evs') throw fail(403, 'Requête refusée.');
    const origin = req.headers.origin;
    if (origin) { let h = ''; try { h = new URL(origin).host; } catch {} if (h !== req.headers.host) throw fail(403, 'Requête refusée.'); }
  }

  if (p === '/api/info' && method === 'GET') return send(res, 200, { signup: ALLOW_SIGNUP });

  if (p === '/api/login' && method === 'POST') {
    const b = await readJson(req, 10000);
    const email = cleanEmail(b.email), ip = clientIp(req), key = ip + '|' + email;
    if (tooMany('ip|' + ip, 40) || tooMany(key, 8)) throw fail(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
    const u = validEmail(email) ? db.prepare('SELECT * FROM users WHERE email=?').get(email) : null;
    const ok = await verifyPassword(typeof b.password === 'string' ? b.password.slice(0, 200) : '', u ? u.pass : DUMMY_HASH);
    if (!u || !ok) { addFail('ip|' + ip); addFail(key); throw fail(401, 'E-mail ou mot de passe incorrect.'); }
    attempts.delete(key);
    db.prepare('UPDATE users SET last_login=? WHERE id=?').run(nowIso(), u.id);
    setCookie(res, req, createSession(u.id), SESSION_MS / 1000);
    return send(res, 200, { email: u.email, role: u.role });
  }

  if (p === '/api/signup' && method === 'POST') {
    if (!ALLOW_SIGNUP) throw fail(403, 'Les inscriptions sont fermées. Demandez un compte à l\'administrateur.');
    const b = await readJson(req, 10000);
    const email = cleanEmail(b.email), ip = clientIp(req);
    if (tooMany('su|' + ip, 10)) throw fail(429, 'Trop de tentatives. Réessayez plus tard.');
    addFail('su|' + ip);
    if (!validEmail(email)) throw fail(400, 'Adresse e-mail invalide.');
    if (!validPw(b.password)) throw fail(400, `Le mot de passe doit contenir au moins ${MIN_PW} caractères.`);
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw fail(409, 'Un compte existe déjà avec cette adresse.');
    const r = db.prepare('INSERT INTO users(email,pass,role,created,last_login) VALUES(?,?,?,?,?)')
      .run(email, await hashPassword(b.password), 'user', nowIso(), nowIso());
    setCookie(res, req, createSession(Number(r.lastInsertRowid)), SESSION_MS / 1000);
    return send(res, 201, { email, role: 'user' });
  }

  const me = sessionUser(req);

  if (p === '/api/logout' && method === 'POST') {
    if (me) db.prepare('DELETE FROM sessions WHERE token=?').run(me.tok);
    setCookie(res, req, '', 0);
    return send(res, 200, { ok: true });
  }
  if (!me) throw fail(401, 'Non connecté.');

  if (p === '/api/me' && method === 'GET') return send(res, 200, { email: me.email, role: me.role });

  if (p === '/api/password' && method === 'POST') {
    const b = await readJson(req, 10000);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(me.id);
    if (tooMany('pw|' + me.id, 8)) throw fail(429, 'Trop de tentatives. Réessayez plus tard.');
    if (!(await verifyPassword(typeof b.old === 'string' ? b.old.slice(0, 200) : '', u.pass))) { addFail('pw|' + me.id); throw fail(403, 'Mot de passe actuel incorrect.'); }
    if (!validPw(b.next)) throw fail(400, `Le nouveau mot de passe doit contenir au moins ${MIN_PW} caractères.`);
    db.prepare('UPDATE users SET pass=? WHERE id=?').run(await hashPassword(b.next), me.id);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(me.id, me.tok);
    return send(res, 200, { ok: true });
  }

  let m;
  if ((m = /^\/api\/year\/(\d{4})$/.exec(p))) {
    const year = Number(m[1]);
    if (year < 2000 || year > 2100) throw fail(400, 'Année invalide.');
    if (method === 'GET') {
      const r = db.prepare('SELECT body FROM year_data WHERE user_id=? AND year=?').get(me.id, year);
      return send(res, 200, r ? JSON.parse(r.body) : { days: {}, pay: {} });
    }
    if (method === 'PUT') {
      const body = JSON.stringify(cleanYear(year, await readJson(req)));
      db.prepare(`INSERT INTO year_data(user_id,year,body,updated) VALUES(?,?,?,?)
                  ON CONFLICT(user_id,year) DO UPDATE SET body=excluded.body, updated=excluded.updated`).run(me.id, year, body, nowIso());
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/config') {
    if (method === 'GET') return send(res, 200, getConfig());
    if (method === 'PUT') {
      if (me.role !== 'admin') throw fail(403, 'Réservé à l\'administrateur.');
      const b = await readJson(req, 20000);
      if (!isNum(b.base) || !isObj(b.rates)) throw fail(400, 'Données invalides.');
      const rates = {};
      for (const k of Object.keys(DEFAULT_CONFIG.rates)) rates[k] = isNum(b.rates[k]) ? b.rates[k] : DEFAULT_CONFIG.rates[k];
      db.prepare("INSERT INTO config(key,value) VALUES('main',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(JSON.stringify({ base: b.base, rates }));
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/users' || /^\/api\/users\/\d+$/.test(p)) {
    if (me.role !== 'admin') throw fail(403, 'Réservé à l\'administrateur.');
    if (p === '/api/users' && method === 'GET') {
      return send(res, 200, { users: db.prepare('SELECT id,email,role,created,last_login FROM users ORDER BY email').all().map(publicUser) });
    }
    if (p === '/api/users' && method === 'POST') {
      const b = await readJson(req, 10000), email = cleanEmail(b.email);
      if (!validEmail(email)) throw fail(400, 'Adresse e-mail invalide.');
      if (!validPw(b.password)) throw fail(400, `Le mot de passe doit contenir au moins ${MIN_PW} caractères.`);
      const role = b.role === 'admin' ? 'admin' : 'user';
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw fail(409, 'Un compte existe déjà avec cette adresse.');
      db.prepare('INSERT INTO users(email,pass,role,created) VALUES(?,?,?,?)').run(email, await hashPassword(b.password), role, nowIso());
      return send(res, 201, { ok: true });
    }
    const id = Number(p.split('/').pop());
    const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    if (!target) throw fail(404, 'Compte introuvable.');
    if (method === 'PATCH') {
      const b = await readJson(req, 10000);
      if (b.role !== undefined) {
        if (b.role !== 'admin' && b.role !== 'user') throw fail(400, 'Rôle invalide.');
        if (target.id === me.id && b.role !== 'admin') throw fail(400, 'Vous ne pouvez pas retirer votre propre rôle d\'administrateur.');
        db.prepare('UPDATE users SET role=? WHERE id=?').run(b.role, id);
      }
      if (b.password !== undefined) {
        if (!validPw(b.password)) throw fail(400, `Le mot de passe doit contenir au moins ${MIN_PW} caractères.`);
        db.prepare('UPDATE users SET pass=? WHERE id=?').run(await hashPassword(b.password), id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      }
      return send(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      if (target.id === me.id) throw fail(400, 'Vous ne pouvez pas supprimer votre propre compte.');
      if (target.role === 'admin' && adminCount() <= 1) throw fail(400, 'Il doit rester au moins un administrateur.');
      db.prepare('DELETE FROM users WHERE id=?').run(id);
      return send(res, 200, { ok: true });
    }
  }

  throw fail(404, 'Introuvable.');
}

/* ---------- fichiers statiques (liste fermée) ---------- */
const PUB = path.join(__dirname, 'public');
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    const f = STATIC[url.pathname];
    if (f && (req.method === 'GET' || req.method === 'HEAD')) {
      const data = fs.readFileSync(path.join(PUB, f[0]));
      res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': f[1], 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    }
    res.writeHead(404, { ...SEC_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Introuvable');
  } catch (e) {
    if (e && e.status) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Erreur du serveur.' });
  }
});

/* ---------- démarrage ---------- */
async function main() {
  const [cmd, who] = process.argv.slice(2);
  DUMMY_HASH = await hashPassword(crypto.randomBytes(8).toString('hex'));

  if (cmd === 'reset-password') {
    const email = cleanEmail(who), pw = process.env.NEW_PASSWORD;
    if (!validEmail(email) || !validPw(pw)) { console.error(`Usage : NEW_PASSWORD='...' node server.js reset-password adresse@exemple.fr (mot de passe de ${MIN_PW} caractères minimum)`); process.exit(1); }
    const r = db.prepare('UPDATE users SET pass=? WHERE email=?').run(await hashPassword(pw), email);
    if (!r.changes) { console.error('Aucun compte avec cette adresse.'); process.exit(1); }
    db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE email=?)').run(email);
    console.log('Mot de passe modifié.'); return;
  }

  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
    const email = cleanEmail(process.env.ADMIN_EMAIL), pw = process.env.ADMIN_PASSWORD;
    if (!validEmail(email) || !validPw(pw)) {
      console.error(`Aucun compte n'existe. Au premier démarrage, définissez ADMIN_EMAIL (une adresse e-mail) et ADMIN_PASSWORD (${MIN_PW} caractères minimum).`);
      process.exit(1);
    }
    db.prepare('INSERT INTO users(email,pass,role,created) VALUES(?,?,?,?)').run(email, await hashPassword(pw), 'admin', nowIso());
    console.log('Compte administrateur créé pour ' + email + '.');
  }
  server.listen(PORT, HOST, () => console.log(`Planning EVS : http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
}
main().catch((e) => { console.error(e); process.exit(1); });
