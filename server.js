// Starts the Labour Link website: npm start
const path = require('path');
const express = require('express');
const db = require('./db');
const { seedIfEmpty, DEMO_PASSWORD } = require('./seed');
const { IS_ONLINE, ON_VERCEL, checkOnlineSettings } = require('./helpers/online');
const { securityHeaders } = require('./middleware/security');
const { loadUser, requireRole } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errorHandler');

// At home only this computer can open the site. A web host needs it open to visitors.
const HOST = IS_ONLINE ? '0.0.0.0' : '127.0.0.1';

// Vercel never calls start(). It only passes on visits, so the first visit opens the database.
let databaseReady = null;

async function prepareDatabase() {
  checkOnlineSettings(DEMO_PASSWORD);
  await db.open();
  await db.applySchema();
  await seedIfEmpty();
}

async function openDatabaseOnFirstVisit(req, res, next) {
  if (!databaseReady) databaseReady = prepareDatabase();
  try {
    await databaseReady;
  } catch (err) {
    databaseReady = null; // try again on the next visit
    await db.close();
    console.error(err.plain ? err.message : err);
    return res.status(503).json({ error: 'The site is not ready yet. Please try again in a moment.' });
  }
  next();
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.static(path.join(__dirname, 'public')));

  if (ON_VERCEL) app.use('/api', openDatabaseOnFirstVisit);
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store'); // answers can hold private data
    next();
  }, loadUser);

  // Only the document upload may be large, and only for a logged in labourer
  app.use('/api/me/verification', requireRole('labourer'), express.json({ limit: '5mb' }));
  app.use('/api', express.json({ limit: '50kb' }), (req, res, next) => {
    req.body = req.body || {};
    next();
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/me', require('./routes/profile'));
  app.use('/api/notifications', require('./routes/notifications'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api', require('./routes/labourers'));
  app.use('/api', require('./routes/bookings'));
  app.use('/api', require('./routes/messages'));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, HOST);
    server.once('listening', () => resolve(server));
    server.once('error', reject);
  });
}

// Opens the database and the port. Returns the real port and a function that stops everything.
async function start(port, dataDir) {
  checkOnlineSettings(DEMO_PASSWORD);
  await db.open(dataDir);
  let server;
  try {
    await db.applySchema();
    await seedIfEmpty();
    server = await listen(createApp(), port);
  } catch (err) {
    await db.close();
    throw err;
  }

  async function stop() {
    const closed = new Promise((resolve) => server.close(resolve));
    const timer = setTimeout(() => server.closeAllConnections(), 2000);
    await closed; // lets running requests finish first
    clearTimeout(timer);
    await db.close();
  }
  return { port: server.address().port, stop };
}

async function main() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be a number from 1 to 65535.');
    process.exitCode = 1;
    return;
  }

  let app;
  try {
    console.log('Starting Labour Link...');
    app = await start(port);
  } catch (err) {
    if (err.code === 'EADDRINUSE') {
      console.error('Port ' + port + ' is already used by another program. Close it, or set PORT to another number.');
    } else if (err.plain) {
      console.error(err.message);
    } else {
      console.error('Labour Link could not start.', err);
    }
    process.exitCode = 1;
    return;
  }
  console.log('Labour Link is running at http://localhost:' + port + '  (press Ctrl+C to stop)');

  let stopping = false;
  async function shutDown() {
    if (stopping) return;
    stopping = true;
    console.log('Stopping...');
    try {
      await app.stop();
      process.exit(0);
    } catch (err) {
      console.error('The database did not close properly.', err);
      process.exit(1);
    }
  }
  process.on('SIGINT', shutDown);  // Ctrl+C
  process.on('SIGTERM', shutDown);
  process.on('SIGHUP', shutDown);  // the terminal window was closed
}

if (require.main === module && !ON_VERCEL) main();

// Vercel uses the app itself, the tests use app.start
module.exports = createApp();
module.exports.start = start;
