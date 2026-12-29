// Checks for everything the browser sends. Each one returns the clean value or throws a 400 error.
const { httpError } = require('./errors');

const MAX_INTEGER = 2147483647; // biggest INTEGER in PostgreSQL

function optionalText(value, label, maxLength) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw httpError(400, label + ' must be text.');
  const clean = value.trim();
  if (clean.length > maxLength) {
    throw httpError(400, label + ' must be ' + maxLength + ' characters or less.');
  }
  if (clean.includes('\0')) throw httpError(400, label + ' contains a character that is not allowed.');
  return clean;
}

function requiredText(value, label, maxLength) {
  const clean = optionalText(value, label, maxLength);
  if (!clean) throw httpError(400, label + ' is required.');
  return clean;
}

function wholeNumber(value, label, min, max) {
  const isDigits = typeof value === 'string' && /^\d{1,10}$/.test(value.trim());
  const number = isDigits ? Number(value) : value;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw httpError(400, label + ' must be a whole number from ' + min + ' to ' + max + '.');
  }
  return number;
}

function idNumber(value, label = 'Id') {
  const isDigits = typeof value === 'string' && /^\d{1,10}$/.test(value);
  const id = isDigits ? Number(value) : value;
  if (!Number.isInteger(id) || id < 1 || id > MAX_INTEGER) {
    throw httpError(400, label + ' is not valid.');
  }
  return id;
}

function trueOrFalse(value, label) {
  if (typeof value !== 'boolean') throw httpError(400, label + ' must be true or false.');
  return value;
}

function oneOf(value, label, choices) {
  if (!choices.includes(value)) {
    throw httpError(400, label + ' must be one of: ' + choices.join(', ') + '.');
  }
  return value;
}

function emailAddress(value) {
  const email = requiredText(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
  return email;
}

function phoneNumber(value) {
  const phone = requiredText(value, 'Phone', 20);
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d\s-]+$/.test(phone) || digits.length < 10 || digits.length > 15) {
    throw httpError(400, 'Enter a valid phone number, for example 0300 1234567.');
  }
  return phone;
}

function personName(value) {
  const name = requiredText(value, 'Full name', 80);
  if (name.length < 2) throw httpError(400, 'Full name is too short.');
  return name;
}

function newPassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw httpError(400, 'Password must be at least 8 characters.');
  }
  if (value.length > 200) throw httpError(400, 'Password must be 200 characters or less.');
  return value;
}

function dateText(value, label) {
  const date = requiredText(value, label, 10);
  const message = label + ' must be a real date like 2026-05-20.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw httpError(400, message);
  // 2026-02-31 would become 3 March, so check that the date did not change
  const parsed = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw httpError(400, message);
  }
  return date;
}

function timeText(value, label) {
  const time = requiredText(value, label, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw httpError(400, label + ' must be a time like 09:30.');
  }
  return time;
}

module.exports = {
  optionalText, requiredText, wholeNumber, idNumber, trueOrFalse, oneOf,
  emailAddress, phoneNumber, personName, newPassword, dateText, timeText
};
