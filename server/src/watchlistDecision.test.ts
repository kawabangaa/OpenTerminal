import { describe, expect, it } from "vitest";
import { sameSymbols, shouldMigrateWatchlist } from "../../web/lib/watchlistDecision.ts";

const DEFAULTS = ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "SPY"];

describe("shouldMigrateWatchlist", () => {
  it("uploads a saved browser list when the server is still the default", () => {
    expect(shouldMigrateWatchlist({ symbols: DEFAULTS, isDefault: true }, ["AAPL", "IBM"])).toBe(true);
  });

  it("uploads a saved browser list when the server list is empty", () => {
    expect(shouldMigrateWatchlist({ symbols: [], isDefault: false }, ["AAPL"])).toBe(true);
  });

  it("does nothing when this browser has never stored a list", () => {
    expect(shouldMigrateWatchlist({ symbols: [], isDefault: false }, null)).toBe(false);
    expect(shouldMigrateWatchlist({ symbols: DEFAULTS, isDefault: true }, null)).toBe(false);
  });

  it("does nothing when the saved list already matches the server", () => {
    expect(shouldMigrateWatchlist({ symbols: DEFAULTS, isDefault: true }, DEFAULTS)).toBe(false);
    expect(shouldMigrateWatchlist({ symbols: [], isDefault: false }, [])).toBe(false);
  });

  it("keeps a customized server list", () => {
    expect(shouldMigrateWatchlist({ symbols: ["IBM"], isDefault: false }, ["AAPL", "NVDA"])).toBe(false);
    expect(shouldMigrateWatchlist({ symbols: ["IBM"], isDefault: false }, null)).toBe(false);
  });

  it("treats order as part of the list", () => {
    expect(sameSymbols(["AAPL", "MSFT"], ["MSFT", "AAPL"])).toBe(false);
  });
});
