// Google sign-in + player profiles (display name, preassigned background).
// Needs DATABASE_URL (Postgres) and GOOGLE_CLIENT_ID. Without them the app runs guest-only.
const crypto = require('crypto');
const express = require('express');

const ThemeKit = require('../public/themes.js');
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const ADMINS = (process.env.ADMIN_EMAILS || 'wesleya@themarcgroupinc.com').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const SESSION_DAYS = 180;

let pool = null;
let verifier = null;
let ready = Promise.resolve();

function enabled() { return !!(pool && CLIENT_ID); }

let inited = false;
function init(opts = {}) {
  if (inited) return ready; // tests may init first with a stub verifier
  inited = true;
  const url = opts.databaseUrl !== undefined ? opts.databaseUrl : process.env.DATABASE_URL;
  if (opts.pool) pool = opts.pool;
  else if (url) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1|railway\.internal/.test(url) ? false : { rejectUnauthorized: false } });
  }
  verifier = opts.verify || (async (token) => {
    const { OAuth2Client } = require('google-auth-library');
    const client = new OAuth2Client(CLIENT_ID);
    const ticket = await client.verifyIdToken({ idToken: token, audience: CLIENT_ID });
    return ticket.getPayload();
  });
  if (!pool) return ready;
  ready = pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      email TEXT PRIMARY KEY,
      google_sub TEXT,
      display_name TEXT NOT NULL,
      theme TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      last_seen TIMESTAMPTZ DEFAULT now()
    );
    UPDATE players SET theme = CASE theme
      WHEN 'steve' THEN 'nfl-pit' WHEN 'wes' THEN 'nhl-phi' WHEN 'neil' THEN 'nfl-nyg'
      WHEN 'kyle' THEN 'nhl-ott' WHEN 'mo' THEN 'fun-treats' ELSE theme END
      WHERE theme IN ('steve', 'wes', 'neil', 'kyle', 'mo');
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL REFERENCES players(email) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `).then(() => console.log('[auth] database ready')).catch(e => { console.error('[auth] database init failed', e.message); pool = null; });
  return ready;
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}

const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 20);
const isAdmin = (email) => ADMINS.includes(String(email || '').toLowerCase());

async function userFromCookie(cookieHeader) {
  if (!pool) return null;
  const sid = parseCookies(cookieHeader).sid;
  if (!sid) return null;
  try {
    const { rows } = await pool.query(
      `SELECT p.email, p.display_name, p.theme FROM sessions s JOIN players p ON p.email = s.email
       WHERE s.token = $1 AND s.created_at > now() - interval '${SESSION_DAYS} days'`, [sid]);
    if (!rows[0]) return null;
    pool.query('UPDATE players SET last_seen = now() WHERE email = $1', [rows[0].email]).catch(() => {});
    return { email: rows[0].email, name: rows[0].display_name, theme: rows[0].theme, admin: isAdmin(rows[0].email) };
  } catch (e) { console.error('[auth] lookup failed', e.message); return null; }
}

function router() {
  const r = express.Router();
  r.use(express.urlencoded({ extended: false }));
  r.use(express.json());

  r.get('/api/config', (req, res) => res.json({ googleClientId: enabled() ? CLIENT_ID : null }));

  // Google posts the sign-in result here (redirect mode works inside iPhone home-screen apps).
  r.post('/auth/google', async (req, res) => {
    if (!enabled()) return res.redirect('/?signin=off');
    try {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.g_csrf_token && req.body.g_csrf_token && cookies.g_csrf_token !== req.body.g_csrf_token) return res.redirect('/?signin=failed');
      const p = await verifier(req.body.credential);
      if (!p || !p.email || p.email_verified === false) return res.redirect('/?signin=failed');
      const email = p.email.toLowerCase();
      await pool.query(
        `INSERT INTO players (email, google_sub, display_name, theme) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET google_sub = EXCLUDED.google_sub, last_seen = now()`,
        [email, p.sub, cleanName(p.given_name || p.name || email.split('@')[0]) || 'Player', isAdmin(email) ? 'nhl-phi' : null]);
      const token = crypto.randomBytes(32).toString('hex');
      await pool.query('INSERT INTO sessions (token, email) VALUES ($1, $2)', [token, email]);
      res.cookie('sid', token, { httpOnly: true, secure: req.secure || req.headers['x-forwarded-proto'] === 'https', sameSite: 'lax', maxAge: SESSION_DAYS * 864e5, path: '/' });
      res.redirect('/?signin=ok');
    } catch (e) {
      console.error('[auth] sign-in failed', e.message);
      res.redirect('/?signin=failed');
    }
  });

  r.post('/auth/logout', async (req, res) => {
    const sid = parseCookies(req.headers.cookie).sid;
    if (pool && sid) await pool.query('DELETE FROM sessions WHERE token = $1', [sid]).catch(() => {});
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  r.get('/api/me', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ user: await userFromCookie(req.headers.cookie) });
  });

  r.post('/api/me', async (req, res) => {
    const u = await userFromCookie(req.headers.cookie);
    if (!u) return res.status(401).json({ error: 'Not signed in' });
    const b = req.body || {};
    const out = { ...u };
    if (b.name !== undefined) {
      const name = cleanName(b.name);
      if (!name) return res.status(400).json({ error: 'Enter a name' });
      await pool.query('UPDATE players SET display_name = $1 WHERE email = $2', [name, u.email]);
      out.name = name;
    }
    if (b.theme !== undefined) {
      const theme = b.theme && ThemeKit.isValid(b.theme) ? b.theme : null;
      await pool.query('UPDATE players SET theme = $1 WHERE email = $2', [theme, u.email]);
      out.theme = theme;
    }
    res.json({ user: out });
  });

  r.get('/api/admin/players', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const u = await userFromCookie(req.headers.cookie);
    if (!u || !u.admin) return res.status(403).json({ error: 'Admins only' });
    const { rows } = await pool.query('SELECT email, display_name, theme, last_seen FROM players ORDER BY last_seen DESC');
    res.json({ players: rows });
  });

  r.post('/api/admin/theme', async (req, res) => {
    const u = await userFromCookie(req.headers.cookie);
    if (!u || !u.admin) return res.status(403).json({ error: 'Admins only' });
    const theme = ThemeKit.isValid(req.body.theme) ? req.body.theme : null;
    const { rowCount } = await pool.query('UPDATE players SET theme = $1 WHERE email = $2', [theme, String(req.body.email || '').toLowerCase()]);
    res.json({ ok: rowCount === 1 });
  });

  return r;
}

module.exports = { init, router, userFromCookie, enabled, pool: () => pool, _test: { parseCookies, cleanName } };
