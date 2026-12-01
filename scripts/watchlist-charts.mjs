#!/usr/bin/env node
/**
 * Screenshot a 6-month (or other) candlestick chart for every watchlist ticker.
 *
 * Uses the Chrome already installed on the machine (Playwright channel "chrome").
 * It does not download a Playwright browser.
 *
 *   npm run charts
 *   npm run charts -- --base http://localhost:3000 --out output/watchlist-charts --range 6M
 *
 * Env: BASE_URL, OUTPUT_DIR, CHART_RANGE, CHART_WIDTH, CHART_HEIGHT,
 *      API_KEY, API_KEY_FILE, CHROME_PATH, CHROME_NO_SANDBOX=1
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const RANGES = ["1D", "5D", "1M", "6M", "YTD", "1Y", "5Y", "MAX"];
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function arg(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) return undefined;
  return value;
}

function option(flag, envName, fallback) {
  return arg(flag) ?? (envName && process.env[envName]) ?? fallback;
}

function usage() {
  console.log(`Usage: node scripts/watchlist-charts.mjs [options]

Options (flags override env vars):
  --base    BASE_URL       Web app origin (default http://localhost:3000)
  --out     OUTPUT_DIR     Folder for PNGs and summary.json (default output/watchlist-charts)
  --range   CHART_RANGE    Candle range: ${RANGES.join(", ")} (default 6M)
  --width   CHART_WIDTH    Chart width in pixels (default 1280)
  --height  CHART_HEIGHT   Chart height in pixels (default 720)
  --api-key API_KEY        Sent as X-Api-Key. Defaults to API_KEY_FILE or data/.api-key.
  --help                   Show this help

CHROME_PATH        Use this Chrome executable instead of channel "chrome"
CHROME_NO_SANDBOX  Set to 1 to launch Chrome with --no-sandbox
`);
}

function parseSize(raw, fallback, name) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 320 || n > 3840) {
    throw new Error(`${name} must be an integer from 320 to 3840 (got ${raw})`);
  }
  return n;
}

async function resolveApiKey(explicit) {
  if (explicit) return explicit.trim();
  if (process.env.API_KEY) return process.env.API_KEY.trim();
  const file = process.env.API_KEY_FILE ?? path.join(repoRoot, "data", ".api-key");
  try {
    const key = (await readFile(file, "utf8")).trim();
    return key || null;
  } catch {
    return null;
  }
}

function safeName(symbol) {
  const cleaned = symbol.replace(/[^A-Z0-9._^=&-]+/gi, "_");
  return cleaned || "symbol";
}

async function launchBrowser() {
  const options = { headless: true };
  if (process.env.CHROME_PATH) {
    if (!existsSync(process.env.CHROME_PATH)) {
      throw new Error(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
    }
    options.executablePath = process.env.CHROME_PATH;
  } else options.channel = "chrome";

  const unsandboxed = process.env.CHROME_NO_SANDBOX === "1";
  const args = unsandboxed ? ["--no-sandbox", "--disable-dev-shm-usage"] : [];
  try {
    return await chromium.launch({ ...options, args });
  } catch (err) {
    if (process.platform === "linux" && !unsandboxed) {
      console.warn("Chrome failed to launch; retrying with --no-sandbox");
      return await chromium.launch({
        ...options,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
      });
    }
    const hint = process.env.CHROME_PATH
      ? `Could not launch Chrome at ${process.env.CHROME_PATH}.`
      : "Could not launch the installed Google Chrome (Playwright channel 'chrome'). Install Chrome or set CHROME_PATH.";
    throw new Error(`${hint} ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    usage();
    return;
  }

  const base = option("--base", "BASE_URL", "http://localhost:3000").replace(/\/+$/, "");
  const outDir = path.resolve(process.cwd(), option("--out", "OUTPUT_DIR", "output/watchlist-charts"));
  const range = option("--range", "CHART_RANGE", "6M").toUpperCase();
  const width = parseSize(option("--width", "CHART_WIDTH", "1280"), 1280, "width");
  const height = parseSize(option("--height", "CHART_HEIGHT", "720"), 720, "height");
  if (!RANGES.includes(range)) {
    throw new Error(`range must be one of ${RANGES.join(", ")} (got ${range})`);
  }

  let origin;
  try {
    origin = new URL(base);
  } catch {
    throw new Error(`BASE_URL is not a valid URL: ${base}`);
  }
  if (origin.protocol !== "http:" && origin.protocol !== "https:") {
    throw new Error(`BASE_URL must be http or https: ${base}`);
  }

  const apiKey = await resolveApiKey(arg("--api-key"));
  const headers = { accept: "application/json" };
  if (apiKey) headers["x-api-key"] = apiKey;

  const watchlistUrl = new URL("/api/watchlist", base);
  const response = await fetch(watchlistUrl, { headers });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload && typeof payload.error === "string" ? payload.error : `HTTP ${response.status}`;
    throw new Error(
      `GET ${watchlistUrl} failed: ${detail}. ` +
        "Point --base at the web app (port 3000). The watchlist API requires the same X-Api-Key as portfolios; " +
        "the web proxy adds it, and a direct API call needs API_KEY or data/.api-key."
    );
  }
  if (!payload || !Array.isArray(payload.symbols)) {
    throw new Error(`GET ${watchlistUrl} did not return a symbols array`);
  }
  const symbols = payload.symbols.filter((symbol) => typeof symbol === "string" && symbol.length > 0);
  await mkdir(outDir, { recursive: true });

  const summary = {
    generatedAt: new Date().toISOString(),
    baseUrl: base,
    range,
    width,
    height,
    charts: [],
  };

  if (symbols.length === 0) {
    await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
    console.log(`Watchlist is empty. Wrote ${path.join(outDir, "summary.json")}`);
    return;
  }

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: "dark",
    });

    for (const symbol of symbols) {
      const page = await context.newPage();
      const chartUrl = new URL(`/chart/${encodeURIComponent(symbol)}`, base);
      chartUrl.searchParams.set("range", range);
      chartUrl.searchParams.set("width", String(width));
      chartUrl.searchParams.set("height", String(height));
      try {
        await page.goto(chartUrl.href, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForFunction(
          () => {
            const el = document.querySelector("#chart-capture");
            const status = el?.getAttribute("data-chart-status");
            return status === "ready" || status === "error";
          },
          { timeout: 45_000 }
        );
        const flag = await page.evaluate(() => window.__OPENTERMINAL_CHART__ ?? null);
        const status = await page.getAttribute("#chart-capture", "data-chart-status");
        if (status !== "ready" || !flag?.ready) {
          const error = flag?.error || `chart status ${status ?? "missing"}`;
          summary.charts.push({ symbol, file: null, lastClose: null, changePct: null, error });
          console.error(`${symbol}: ${error}`);
          continue;
        }

        const file = `${safeName(symbol)}.png`;
        await page.locator("#chart-capture").screenshot({ path: path.join(outDir, file) });
        const lastClose = numberOr(flag.lastClose, await page.getAttribute("#chart-capture", "data-last-close"));
        const changePct = numberOr(flag.changePct, await page.getAttribute("#chart-capture", "data-change-pct"));
        summary.charts.push({ symbol, file, lastClose, changePct });
        console.log(`${symbol}: ${file} close=${lastClose} change=${changePct}`);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        summary.charts.push({ symbol, file: null, lastClose: null, changePct: null, error });
        console.error(`${symbol}: ${error}`);
      } finally {
        await page.close();
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }

  const summaryPath = path.join(outDir, "summary.json");
  await writeFile(summaryPath, JSON.stringify(summary, null, 2) + "\n");
  const failed = summary.charts.filter((chart) => chart.error).length;
  console.log(`Wrote ${summary.charts.length - failed} chart(s) to ${outDir}`);
  console.log(`Summary: ${summaryPath}`);
  if (failed > 0) {
    console.error(`${failed} chart(s) failed`);
    process.exitCode = 1;
  }
}

function numberOr(primary, fallback) {
  if (typeof primary === "number" && Number.isFinite(primary)) return primary;
  if (primary === null) return null;
  if (fallback === null || fallback === undefined || fallback === "") return null;
  const n = Number(fallback);
  return Number.isFinite(n) ? n : null;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
