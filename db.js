// db.js
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const DB_PATH = path.join(__dirname, 'data.db');

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Failed to open DB', err);
    process.exit(1);
  }
});

const init = () => {
  const create = `
  CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    wellbeing_score INTEGER NOT NULL,
    concerns TEXT,
    free_text TEXT,
    campus_area TEXT,
    year_level TEXT
  );
  `;
  db.run(create);
};

module.exports = { db, init };
