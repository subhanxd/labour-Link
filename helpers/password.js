// Passwords are never stored. We store "salt:hash", made with scrypt.
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return salt + ':' + hash.toString('hex');
}

async function checkPassword(password, stored) {
  const [salt, savedHash] = stored.split(':');
  const hash = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(hash, Buffer.from(savedHash, 'hex'));
}

module.exports = { hashPassword, checkPassword };
