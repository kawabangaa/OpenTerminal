import { db } from "./db.js";

/** Keep in sync with the initial list in web/store/terminal.ts. */
export const DEFAULT_WATCHLIST = ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "SPY"];

// Same shape web/lib/symbol.ts accepts, so a ticker the UI can store is a ticker the API can store.
const SYMBOL_RE = /^(?=.*[A-Z0-9])[A-Z0-9.\-^=&]{1,20}$/;

export function normalizeWatchSymbol(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  return SYMBOL_RE.test(s) ? s : null;
}

export function isDefaultWatchlist(symbols: string[]): boolean {
  return (
    symbols.length === DEFAULT_WATCHLIST.length && symbols.every((symbol, i) => symbol === DEFAULT_WATCHLIST[i])
  );
}

export type WatchlistRecord = { symbols: string[]; isDefault: boolean };

function parseSymbols(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((symbol): symbol is string => typeof symbol === "string");
  } catch {
    return [];
  }
}

/** Insert the default list only when no watchlist row exists yet. */
export function ensureWatchlistSeed(): void {
  db.prepare(
    `INSERT INTO watchlist (id, symbols_json) VALUES (1, ?)
     ON CONFLICT(id) DO NOTHING`
  ).run(JSON.stringify(DEFAULT_WATCHLIST));
}

export function readWatchlist(): WatchlistRecord {
  ensureWatchlistSeed();
  const row = db.prepare("SELECT symbols_json FROM watchlist WHERE id = 1").get() as
    | { symbols_json: string }
    | undefined;
  const symbols = row ? parseSymbols(row.symbols_json) : [];
  return { symbols, isDefault: isDefaultWatchlist(symbols) };
}

export function writeWatchlist(symbols: string[]): WatchlistRecord {
  db.prepare(
    `INSERT INTO watchlist (id, symbols_json) VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET symbols_json = excluded.symbols_json`
  ).run(JSON.stringify(symbols));
  return { symbols, isDefault: isDefaultWatchlist(symbols) };
}

ensureWatchlistSeed();
