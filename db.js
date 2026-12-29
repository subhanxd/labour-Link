// The database connection. The rest of the app only uses query() and transaction().
// By default it runs PostgreSQL inside Node (PGlite) and keeps the data in ./data.
// If DATABASE_URL is set it connects to a normal PostgreSQL server instead.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));

// How to read some PostgreSQL types (the numbers are PostgreSQL's own type ids)
const PARSERS = {
  1082: (value) => value,             // DATE   -> 'YYYY-MM-DD'
  1083: (value) => value.slice(0, 5), // TIME   -> 'HH:MM'
  20: Number,                         // BIGINT -> number (COUNT)
  1700: Number                        // NUMERIC -> number (AVG)
};

let connection = null;

// ---------- Lock file ----------
// Two programs writing to ./data at the same time would damage it,
// so the first one leaves a file with its process id next to the folder.

function processIsRunning(pid) {
  try {
    process.kill(pid, 0); // signal 0 only checks, it does not stop anything
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function lockDataFolder(dataDir) {
  const lockFile = dataDir + '.lock';
  try {
    fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const pid = Number(fs.readFileSync(lockFile, 'utf8'));
    if (pid && processIsRunning(pid)) {
      const locked = new Error(
        'The database is already in use by another program (process ' + pid + ').\n' +
        'Stop the running Labour Link server first (Ctrl+C in its window), then try again.\n' +
        'If nothing is running, delete this file: ' + lockFile
      );
      locked.plain = true;
      throw locked;
    }
    // The program that made the file has gone, so take over
    fs.writeFileSync(lockFile, String(process.pid));
  }

  function unlock() {
    process.removeListener('exit', unlock);
    fs.rmSync(lockFile, { force: true });
  }
  process.on('exit', unlock);
  return unlock;
}

// ---------- Built-in database (PGlite) ----------

async function openPGlite(dataDir) {
  const { PGlite } = require('@electric-sql/pglite');
  const unlock = lockDataFolder(dataDir);
  let database;
  try {
    database = await PGlite.create(dataDir, { parsers: PARSERS });
  } catch (err) {
    unlock();
    throw err;
  }

  return {
    query: async (sql, params) => (await database.query(sql, params)).rows,
    exec: (sql) => database.exec(sql),
    transaction: (work) => database.transaction((tx) => work({
      query: async (sql, params) => (await tx.query(sql, params)).rows
    })),
    close: async () => {
      await database.close();
      unlock();
    }
  };
}

// ---------- PostgreSQL server ----------

async function openPostgres(connectionString) {
  const { Pool, types } = require('pg');
  for (const id of Object.keys(PARSERS)) types.setTypeParser(Number(id), PARSERS[id]);

  const pool = new Pool({ connectionString });
  pool.on('error', (err) => console.error('Database connection lost:', err.message));
  await pool.query('SELECT 1'); // fail now if the address is wrong

  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    exec: async (sql) => [].concat(await pool.query(sql)),
    transaction: async (work) => {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('BEGIN');
        const result = await work({
          query: async (sql, params) => (await client.query(sql, params)).rows
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          broken = rollbackError; // do not put this connection back in the pool
        }
        throw err;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end()
  };
}

// ---------- Used by the rest of the app ----------

async function open(dataDir = DATA_DIR) {
  connection = process.env.DATABASE_URL
    ? await openPostgres(process.env.DATABASE_URL)
    : await openPGlite(dataDir);
}

async function close() {
  if (!connection) return;
  const closing = connection;
  connection = null;
  await closing.close();
}

// Runs one statement and gives back its rows
function query(sql, params = []) {
  return connection.query(sql, params);
}

// Runs several statements as one step: if anything fails, nothing is saved.
// Inside it use only the tx object, for example tx.query(...).
function transaction(work) {
  return connection.transaction(work);
}

// Runs a whole SQL script (no parameters)
function exec(sql) {
  return connection.exec(sql);
}

function applySchema() {
  return exec(fs.readFileSync(path.join(__dirname, 'database', 'schema.sql'), 'utf8'));
}

module.exports = { DATA_DIR, open, close, query, transaction, exec, applySchema, lockDataFolder };
