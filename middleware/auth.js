const crypto = require('crypto');
const db = require('../db');
const { httpError } = require('../helpers/errors');
const { IS_ONLINE } = require('../helpers/online');

const COOKIE_NAME = 'll_session';
const SESSION_DAYS = 7;
// secure: online, the login cookie is only ever sent over https
const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'strict', path: '/', secure: IS_ONLINE };

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function readToken(req) {
  const match = /(?:^|;\s*)ll_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '');
  return match ? match[1] : null;
}

async function endSession(req) {
  const token = readToken(req);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

async function startSession(req, res, userId) {
  await endSession(req);
  await db.query('DELETE FROM sessions WHERE expires_at < now()');
  const token = crypto.randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + $3::integer * interval '1 day')`,
    [sha256(token), userId, SESSION_DAYS]
  );
  res.cookie(COOKIE_NAME, token, { ...COOKIE_OPTIONS, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
}

// Runs before every API route. Sets req.user, or null when nobody is logged in.
async function loadUser(req, res, next) {
  req.user = null;
  const token = readToken(req);
  if (token) {
    const rows = await db.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active`,
      [sha256(token)]
    );
    req.user = rows[0] || null;
  }
  next();
}

function requireLogin(req, res, next) {
  if (!req.user) throw httpError(401, 'Please log in first.');
  next();
}

// Example: requireRole('customer', 'labourer')
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw httpError(401, 'Please log in first.');
    if (!roles.includes(req.user.role)) {
      throw httpError(403, 'Your account is not allowed to do this.');
    }
    next();
  };
}

module.exports = { startSession, endSession, clearSessionCookie, loadUser, requireLogin, requireRole };
