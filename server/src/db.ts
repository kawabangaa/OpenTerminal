import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// DATA_DIR lets the Docker image point this at the mounted volume: once
// compiled, dist/db.js sits two levels below /app instead of server/src, so
// the source-relative default below would otherwise resolve outside /app.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const dataDir = process.env.DATA_DIR ?? join(root, "data");
mkdirSync(dataDir, { recursive: true });

export const db = new Database(join(dataDir, "terminal.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS portfolios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  portfolio_id INTEGER NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('BUY','SELL')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  price REAL NOT NULL CHECK (price >= 0),
  executed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS unusual_volume_runs (
  session_date   TEXT PRIMARY KEY,
  run_at         TEXT NOT NULL,
  enriched_at    TEXT,
  status         TEXT NOT NULL CHECK (status IN ('list','complete')),
  early_close    INTEGER NOT NULL DEFAULT 0,
  spy_change_pct REAL,
  universe_size  INTEGER NOT NULL,
  summary_json   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS unusual_volume_rows (
  session_date   TEXT NOT NULL REFERENCES unusual_volume_runs(session_date) ON DELETE CASCADE,
  symbol         TEXT NOT NULL,
  rvol           REAL NOT NULL,
  row_json       TEXT NOT NULL,
  catalyst_json  TEXT,
  PRIMARY KEY (session_date, symbol)
);
CREATE TABLE IF NOT EXISTS unusual_volume_seasoned (
  symbol         TEXT PRIMARY KEY,
  checked_at     TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS unusual_volume_refresh (
  session_date   TEXT PRIMARY KEY,
  last_refresh   TEXT NOT NULL
);
-- One row for the user's watchlist. An empty symbols_json is a real cleared
-- list; the row stays so a restart does not recreate the default.
CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  symbols_json TEXT NOT NULL
);
`);

const defaultPortfolio = db.prepare("SELECT id FROM portfolios LIMIT 1").get();
if (!defaultPortfolio) {
  db.prepare("INSERT INTO portfolios (name) VALUES (?)").run("Main");
}
