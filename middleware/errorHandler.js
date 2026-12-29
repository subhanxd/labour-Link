// Turns every error into { "error": "message" } with a suitable status.

// PostgreSQL error codes that can still happen when two people act at the same moment
const DATABASE_ERRORS = {
  23505: [409, 'This already exists.'],
  23503: [409, 'This is linked to something that was changed or removed. Refresh and try again.'],
  '40P01': [409, 'Someone else changed this at the same time. Please try again.']
};

function notFound(req, res) {
  res.status(404).json({ error: 'Not found.' });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.showToUser) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request is not valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large.' });
  }
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'The request is not valid.' });
  }
  if (Object.hasOwn(DATABASE_ERRORS, err.code || '')) {
    const [status, message] = DATABASE_ERRORS[err.code];
    return res.status(status).json({ error: message });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
}

module.exports = { notFound, errorHandler };
