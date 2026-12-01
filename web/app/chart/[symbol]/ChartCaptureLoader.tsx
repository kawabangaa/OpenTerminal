"use client";

import dynamic from "next/dynamic";
import type { ChartRange } from "../../../lib/chartRanges";

// Same reason the workspace is client-only: the chart library and the
// persisted workspace store are browser APIs. The screenshot script waits
// until the client marks the chart ready.
const ChartCapture = dynamic(() => import("./ChartCapture"), { ssr: false });

export default function ChartCaptureLoader(props: {
  symbol: string;
  range: ChartRange;
  width: number;
  height: number;
}) {
  return <ChartCapture {...props} />;
}
