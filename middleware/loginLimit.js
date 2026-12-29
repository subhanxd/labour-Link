// Stops password guessing: 10 wrong tries for one email means a 15 minute wait.
// Kept in memory, so restarting the server clears it.
const { httpError } = require('../helpers/errors');

const MAX_TRIES = 10;
const WAIT_MS = 15 * 60 * 1000;
const attempts = new Map(); // email -> { count, until }

function removeOldAttempts() {
  for (const [email, attempt] of attempts) {
    if (attempt.until < Date.now()) attempts.delete(email);
  }
}

// Counts the try before the password is checked, so many tries at once cannot get past it
function countLoginTry(email) {
  removeOldAttempts();
  const attempt = attempts.get(email) || { count: 0, until: Date.now() + WAIT_MS };
  if (attempt.count >= MAX_TRIES) {
    throw httpError(429, 'Too many wrong passwords. Please wait 15 minutes and try again.');
  }
  attempt.count += 1;
  attempts.set(email, attempt);
}

function clearLoginTries(email) {
  attempts.delete(email);
}

module.exports = { countLoginTry, clearLoginTries };
