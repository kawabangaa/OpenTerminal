import { Router } from "express";
import { z } from "zod";
import { normalizeWatchSymbol, readWatchlist, writeWatchlist } from "../watchlistStore.js";

export const watchlistRouter = Router();

const MAX_SYMBOLS = 150;

watchlistRouter.get("/", (_req, res) => {
  res.json(readWatchlist());
});

const putSchema = z.object({
  symbols: z.array(z.string()).max(MAX_SYMBOLS),
});

watchlistRouter.put("/", (req, res) => {
  const parsed = putSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: `symbols must be an array of at most ${MAX_SYMBOLS} tickers` });
  }

  const symbols: string[] = [];
  for (const raw of parsed.data.symbols) {
    const symbol = normalizeWatchSymbol(raw);
    if (!symbol) return res.status(400).json({ error: `invalid symbol: ${raw}` });
    if (!symbols.includes(symbol)) symbols.push(symbol);
  }

  res.json(writeWatchlist(symbols));
});
