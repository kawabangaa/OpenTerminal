import type { Metadata } from "next";
import ChartCaptureLoader from "./ChartCaptureLoader";
import {
  DEFAULT_CHART_HEIGHT,
  DEFAULT_CHART_WIDTH,
  parseChartRange,
  parseChartSize,
} from "../../../lib/chartRanges";
import { decodeRouteParam, normalizeSymbol } from "../../../lib/symbol";

type Search = {
  range?: string | string[];
  width?: string | string[];
  height?: string | string[];
};

type Props = {
  params: Promise<{ symbol: string }>;
  searchParams: Promise<Search>;
};

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  const decoded = decodeRouteParam(symbol);
  const label = normalizeSymbol(decoded) ?? decoded.toUpperCase();
  return { title: `${label} · OpenTerminal` };
}

/** One symbol, fixed size, no workspace. Used by the watchlist screenshot job. */
export default async function ChartPage({ params, searchParams }: Props) {
  const { symbol: rawSymbol } = await params;
  const symbol = decodeRouteParam(rawSymbol);
  const sp = await searchParams;
  const range = parseChartRange(one(sp.range));
  const width = parseChartSize(one(sp.width), DEFAULT_CHART_WIDTH);
  const height = parseChartSize(one(sp.height), DEFAULT_CHART_HEIGHT);
  return <ChartCaptureLoader symbol={symbol} range={range} width={width} height={height} />;
}
