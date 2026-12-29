// Settings for when the site runs on the internet.
// Render sets NODE_ENV=production and Vercel sets VERCEL.
// On your own computer none of this is used.
const ON_VERCEL = Boolean(process.env.VERCEL);
const IS_ONLINE = ON_VERCEL || process.env.NODE_ENV === 'production';

// Some hosts use this other name for the database address
if (IS_ONLINE && !process.env.DATABASE_URL && process.env.POSTGRES_URL) {
  process.env.DATABASE_URL = process.env.POSTGRES_URL;
}

// Stops the server with a clear message if a setting is missing or unsafe
function checkOnlineSettings(demoPassword) {
  if (!IS_ONLINE) return;
  const problems = [];
  const password = process.env.ADMIN_PASSWORD || '';
  if (!process.env.DATABASE_URL) problems.push('DATABASE_URL is missing (the address of your PostgreSQL database).');
  if (!/^\S+@\S+\.\S+$/.test(process.env.ADMIN_EMAIL || '')) problems.push('ADMIN_EMAIL is missing or is not an email address.');
  if (password.length < 12) problems.push('ADMIN_PASSWORD must have at least 12 characters.');
  if (password === demoPassword) problems.push('ADMIN_PASSWORD must not be the demo password.');
  if (problems.length === 0) return;

  const error = new Error('Labour Link cannot go online yet:\n- ' + problems.join('\n- '));
  error.plain = true;
  throw error;
}

module.exports = { IS_ONLINE, ON_VERCEL, checkOnlineSettings };
