// Runs SQL on the database and prints the result as a table.
// Example: npm run sql -- "SELECT id, full_name, role FROM users"
const fs = require('fs');
const db = require('./db');

function printable(row) {
  const copy = {};
  for (const [column, value] of Object.entries(row)) {
    if (value instanceof Uint8Array) copy[column] = '(file, ' + value.length + ' bytes)';
    else if (value instanceof Date) copy[column] = value.toISOString();
    else copy[column] = value;
  }
  return copy;
}

async function main() {
  const sql = process.argv.slice(2).join(' ').trim();
  if (!sql) {
    console.log('Write the SQL in quotes, for example:');
    console.log('  npm run sql -- "SELECT id, full_name, role FROM users"');
    return;
  }
  if (!process.env.DATABASE_URL && !fs.existsSync(db.DATA_DIR)) {
    throw new Error('There is no database yet. Run "npm start" once to create it.');
  }

  await db.open();
  try {
    const results = await db.exec(sql);
    for (const result of results) {
      if (result.fields && result.fields.length > 0) {
        console.table(result.rows.map(printable));
        console.log(result.rows.length + ' row(s)');
      } else {
        console.log('Done. Rows changed: ' + (result.affectedRows ?? result.rowCount ?? 0));
      }
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
