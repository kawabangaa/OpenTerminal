export const CHART_RANGES = ["1D", "5D", "1M", "6M", "YTD", "1Y", "5Y", "MAX"] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

export const DEFAULT_CHART_RANGE: ChartRange = "6M";
export const DEFAULT_CHART_WIDTH = 1280;
export const DEFAULT_CHART_HEIGHT = 720;

export function parseChartRange(raw: string | undefined): ChartRange {
  const value = (raw ?? DEFAULT_CHART_RANGE).toUpperCase();
  return (CHART_RANGES as readonly string[]).includes(value) ? (value as ChartRange) : DEFAULT_CHART_RANGE;
}

/** Pixel size for the standalone chart. Out-of-range values clamp; junk falls back. */
export function parseChartSize(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(3840, Math.max(320, Math.round(n)));
}
