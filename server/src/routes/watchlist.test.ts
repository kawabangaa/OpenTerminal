import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const KEY = "test-watchlist-key";

let tmpDir: string;
let server: Server;
let base: string;
let db: (typeof import("../db.js"))["db"];
let ensureWatchlistSeed: (typeof import("../watchlistStore.js"))["ensureWatchlistSeed"];

beforeAll(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "ot-watchlist-"));
  process.env.DATA_DIR = tmpDir;
  process.env.API_KEY = KEY;

  const express = (await import("express")).default;
  const { requireApiKey } = await import("../auth.js");
  const { watchlistRouter } = await import("./watchlist.js");
  ({ db } = await import("../db.js"));
  ({ ensureWatchlistSeed } = await import("../watchlistStore.js"));

  const app = express();
  app.use(express.json());
  app.use("/api/watchlist", requireApiKey, watchlistRouter);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(() => {
  server?.close();
  db?.close();
  rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.DATA_DIR;
  delete process.env.API_KEY;
});

async function api(path: string, init: RequestInit = {}, key: string | null = KEY) {
  const headers = new Headers(init.headers);
  if (key) headers.set("x-api-key", key);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const res = await fetch(`${base}${path}`, { ...init, headers });
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
}

describe("GET/PUT /api/watchlist", () => {
  it("rejects a missing or wrong API key", async () => {
    const missing = await api("/api/watchlist", {}, null);
    const wrong = await api("/api/watchlist", {}, "nope");
    const put = await api("/api/watchlist", { method: "PUT", body: JSON.stringify({ symbols: ["IBM"] }) }, null);
    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(put.status).toBe(401);
  });

  it("returns the seeded default list", async () => {
    const { status, body } = await api("/api/watchlist");
    expect(status).toBe(200);
    expect(body).toEqual({
      symbols: ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "SPY"],
      isDefault: true,
    });
  });

  it("replaces the list, preserves order, uppercases, and drops duplicates", async () => {
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({ symbols: ["brk-b", "AAPL", "aapl", "^GSPC"] }),
    });
    expect(put.status).toBe(200);
    expect(put.body).toEqual({ symbols: ["BRK-B", "AAPL", "^GSPC"], isDefault: false });

    const got = await api("/api/watchlist");
    expect(got.body).toEqual(put.body);
  });

  it("rejects an invalid symbol and leaves the saved list alone", async () => {
    const before = await api("/api/watchlist");
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({ symbols: ["AAPL", "not a ticker"] }),
    });
    expect(put.status).toBe(400);
    const after = await api("/api/watchlist");
    expect(after.body).toEqual(before.body);
  });

  it("rejects a body that is not a symbol array", async () => {
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({ symbols: "AAPL" }),
    });
    expect(put.status).toBe(400);
  });

  it("rejects more than 150 symbols", async () => {
    const symbols = Array.from({ length: 151 }, (_, i) => `S${i}`);
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({ symbols }),
    });
    expect(put.status).toBe(400);
  });

  it("keeps an explicitly cleared list empty across a re-seed", async () => {
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({ symbols: [] }),
    });
    expect(put.body).toEqual({ symbols: [], isDefault: false });
    ensureWatchlistSeed();
    const got = await api("/api/watchlist");
    expect(got.body).toEqual({ symbols: [], isDefault: false });
  });

  it("reports isDefault again when the default list is saved", async () => {
    const put = await api("/api/watchlist", {
      method: "PUT",
      body: JSON.stringify({
        symbols: ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "SPY"],
      }),
    });
    expect(put.body).toEqual({
      symbols: ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "SPY"],
      isDefault: true,
    });
  });
});
