"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import ChartWidget, { type ChartReadyInfo } from "../../../components/widgets/ChartWidget";
import { apiGet, fmt, pctClass, type Quote } from "../../../lib/api";
import type { ChartRange } from "../../../lib/chartRanges";
import { decodeRouteParam, normalizeSymbol } from "../../../lib/symbol";

export type ChartFlag = {
  ready: boolean;
  symbol: string;
  range: string;
  lastClose: number | null;
  /** Day percent from the quote when the quote loads, otherwise last bar vs prior bar. */
  changePct: number | null;
  error?: string;
};

declare global {
  interface Window {
    __OPENTERMINAL_CHART__?: ChartFlag;
  }
}

function publish(flag: ChartFlag) {
  window.__OPENTERMINAL_CHART__ = flag;
}

export default function ChartCapture({
  symbol: rawSymbol,
  range,
  width,
  height,
}: {
  symbol: string;
  range: ChartRange;
  width: number;
  height: number;
}) {
  const symbol = normalizeSymbol(decodeRouteParam(rawSymbol));
  const [chartInfo, setChartInfo] = useState<ChartReadyInfo | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [quoteGaveUp, setQuoteGaveUp] = useState(false);
  const [shownSymbol, setShownSymbol] = useState(symbol);

  if (symbol !== shownSymbol) {
    setShownSymbol(symbol);
    setChartInfo(null);
    setChartError(null);
    setQuoteGaveUp(false);
  }

  const quote = useQuery({
    queryKey: ["chart-capture-quote", symbol],
    queryFn: () => apiGet<Quote[]>(`/api/quotes?symbols=${encodeURIComponent(symbol ?? "")}`),
    enabled: Boolean(symbol),
    retry: 1,
    refetchInterval: false,
  });

  useEffect(() => {
    if (!symbol) return;
    // The chart can paint before the quote returns. Cap the wait so a slow
    // quote still lets the screenshot proceed with the candle-to-candle change.
    const timer = window.setTimeout(() => setQuoteGaveUp(true), 12_000);
    return () => window.clearTimeout(timer);
  }, [symbol]);

  const quoteSettled = !symbol || quote.isSuccess || quote.isError || quoteGaveUp;
  const quoteRow =
    quote.data?.find((row) => row.symbol.toUpperCase() === symbol) ?? quote.data?.[0];

  let status: "pending" | "ready" | "error" = "pending";
  let errorMessage: string | null = null;
  let lastClose: number | null = null;
  let changePct: number | null = null;

  if (symbol !== shownSymbol) {
    status = "pending";
  } else if (!symbol) {
    status = "error";
    errorMessage = "invalid symbol";
  } else if (chartError && !chartInfo) {
    status = "error";
    errorMessage = chartError;
  } else if (chartInfo && quoteSettled) {
    status = "ready";
    lastClose = chartInfo.lastClose;
    changePct = quoteRow?.changePercent ?? chartInfo.changePct;
  }

  // Set in render, before the browser paints the data attribute, so a headless
  // page that sees data-chart-ready can read the flag on the same turn.
  if (symbol === shownSymbol && typeof window !== "undefined" && status !== "pending") {
    publish({
      ready: status === "ready",
      symbol: symbol ?? rawSymbol,
      range,
      lastClose,
      changePct,
      error: errorMessage ?? undefined,
    });
  }

  const changeLabel =
    changePct === null || !Number.isFinite(changePct)
      ? "—"
      : `${changePct > 0 ? "+" : ""}${changePct.toFixed(2)}%`;

  return (
    <div
      id="chart-capture"
      className="terminal-panel"
      style={{ width, height }}
      data-chart-ready={status === "ready" ? "true" : "false"}
      data-chart-status={status}
      data-symbol={symbol ?? rawSymbol}
      data-range={range}
      data-last-close={lastClose ?? ""}
      data-change-pct={changePct ?? ""}
    >
      <div className="panel-title" style={{ cursor: "default" }}>
        <span>{symbol ?? rawSymbol}</span>
        <span className="flex gap-3">
          <span className="dim">{range}</span>
          {status === "ready" && (
            <>
              <span>{fmt(lastClose)}</span>
              <span className={pctClass(changePct)}>{changeLabel}</span>
            </>
          )}
          {status === "error" && <span className="down">{errorMessage}</span>}
        </span>
      </div>
      <div className="flex-1 min-h-0">
        {symbol && (
          <ChartWidget
            key={`${symbol}-${range}`}
            symbol={symbol}
            initialRange={range}
            hideControls
            screenshot
            onReady={(info) => {
              setChartError(null);
              setChartInfo(info);
            }}
            onError={(message) => {
              setChartInfo(null);
              setChartError(message);
            }}
          />
        )}
      </div>
    </div>
  );
}
