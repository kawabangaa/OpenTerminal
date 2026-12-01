/** Order-sensitive: watchlist order is part of what the user arranged. */
export function sameSymbols(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((symbol, i) => symbol === b[i]);
}

/**
 * Upload the browser list when the server has not been customized yet.
 * `local` is null when this browser has no saved workspace (first visit).
 * An empty server list and the untouched default list are both treated as
 * "not the user's list yet", so an existing browser list is not discarded.
 */
export function shouldMigrateWatchlist(
  server: { symbols: string[]; isDefault: boolean },
  local: string[] | null
): boolean {
  if (!local) return false;
  const serverBlank = server.symbols.length === 0 || server.isDefault;
  if (!serverBlank) return false;
  return !sameSymbols(server.symbols, local);
}
