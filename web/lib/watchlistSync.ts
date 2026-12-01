"use client";

import { apiGet, apiPut } from "./api";
import { sameSymbols, shouldMigrateWatchlist } from "./watchlistDecision";
import { normalizeSymbol } from "./symbol";
import { onWatchlistChange, useTerminal, WORKSPACE_STORAGE_KEY } from "../store/terminal";

type WatchlistResponse = { symbols: string[]; isDefault: boolean };

let started = false;
let applyingRemote = false;
let syncFinished = false;
let editsDuringSync = 0;
let queued: string[] | null = null;
let pending: string[] | null = null;
let flushing = false;

function pushWatchlist(symbols: string[]) {
  pending = symbols.slice();
  void flush();
}

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (pending) {
      const next = pending;
      pending = null;
      try {
        await apiPut("/api/watchlist", { symbols: next });
      } catch (err) {
        // The widget already shows the local list. A later load will try again.
        console.warn("[watchlist] could not save to the server; keeping this browser's list", err);
        break;
      }
    }
  } finally {
    flushing = false;
    if (pending) void flush();
  }
}

/** The list zustand persisted, or null when this browser has no saved workspace. */
function readStoredWatchlist(): string[] | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { watchlist?: unknown } };
    const list = parsed.state?.watchlist;
    if (!Array.isArray(list)) return null;
    const symbols: string[] = [];
    for (const item of list) {
      if (typeof item !== "string") continue;
      const symbol = normalizeSymbol(item);
      if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
    }
    return symbols;
  } catch {
    return null;
  }
}

function isWatchlistResponse(value: unknown): value is WatchlistResponse {
  if (!value || typeof value !== "object") return false;
  const body = value as WatchlistResponse;
  return (
    Array.isArray(body.symbols) &&
    body.symbols.every((symbol) => typeof symbol === "string") &&
    typeof body.isDefault === "boolean"
  );
}

function applyRemote(symbols: string[]) {
  if (sameSymbols(useTerminal.getState().watchlist, symbols)) return;
  applyingRemote = true;
  useTerminal.setState({ watchlist: symbols });
  applyingRemote = false;
}

async function reconcileWatchlist() {
  let remote: WatchlistResponse | null = null;
  try {
    const body = await apiGet<unknown>("/api/watchlist");
    if (isWatchlistResponse(body)) remote = body;
    else console.warn("[watchlist] unexpected response; keeping this browser's list");
  } catch (err) {
    console.warn("[watchlist] server unreachable; using this browser's list", err);
  }

  // An add/remove during the fetch wins for this session and is pushed as-is.
  if (editsDuringSync > 0) {
    syncFinished = true;
    if (queued) pushWatchlist(queued);
    return;
  }

  if (remote) {
    const local = readStoredWatchlist();
    if (local && shouldMigrateWatchlist(remote, local)) {
      applyRemote(local);
      pushWatchlist(local);
    } else {
      applyRemote(remote.symbols);
    }
  }

  syncFinished = true;
}

/** Load the server watchlist once per page, after the local workspace has rehydrated. */
export function startWatchlistSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  onWatchlistChange((symbols) => {
    if (applyingRemote) return;
    if (!syncFinished) {
      editsDuringSync += 1;
      queued = symbols.slice();
      return;
    }
    pushWatchlist(symbols);
  });

  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    void reconcileWatchlist();
  };

  if (useTerminal.persist.hasHydrated()) {
    run();
    return;
  }
  const unsub = useTerminal.persist.onFinishHydration(() => {
    unsub();
    run();
  });
  if (useTerminal.persist.hasHydrated()) {
    unsub();
    run();
  }
}
