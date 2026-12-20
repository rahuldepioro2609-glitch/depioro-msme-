export interface WebVitalMetric {
  name: "LCP" | "CLS" | "FCP" | "INP" | "TTFB";
  value: number;
  rating: "good" | "needs-improvement" | "poor";
}

const THRESHOLDS: Record<WebVitalMetric["name"], [number, number]> = {
  LCP: [2500, 4000],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  INP: [200, 500],
  TTFB: [800, 1800],
};

function rate(name: WebVitalMetric["name"], value: number): WebVitalMetric["rating"] {
  const [good, poor] = THRESHOLDS[name];
  if (value <= good) return "good";
  if (value <= poor) return "needs-improvement";
  return "poor";
}

const collected = new Map<WebVitalMetric["name"], WebVitalMetric>();

export function getCollectedWebVitals(): WebVitalMetric[] {
  return Array.from(collected.values());
}

/**
 * Zero-dependency Core Web Vitals observer using native PerformanceObserver APIs.
 */
export function observeWebVitals(onMetric?: (metric: WebVitalMetric) => void): void {
  if (typeof window === "undefined" || typeof PerformanceObserver === "undefined") return;

  const emit = (name: WebVitalMetric["name"], rawValue: number) => {
    const value = name === "CLS" ? Math.round(rawValue * 1000) / 1000 : Math.round(rawValue);
    const metric: WebVitalMetric = { name, value, rating: rate(name, value) };
    collected.set(name, metric);
    onMetric?.(metric);
  };

  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.responseStart > 0) {
      emit("TTFB", nav.responseStart);
    }
  } catch {
    // ignore unsupported timing APIs
  }

  const safeObserve = (type: string, handler: (entries: PerformanceEntry[]) => void) => {
    try {
      const obs = new PerformanceObserver((list) => handler(list.getEntries()));
      obs.observe({ type, buffered: true });
    } catch {
      // entry type not supported by browser
    }
  };

  safeObserve("paint", (entries) => {
    for (const e of entries) {
      if (e.name === "first-contentful-paint") emit("FCP", e.startTime);
    }
  });

  safeObserve("largest-contentful-paint", (entries) => {
    const last = entries[entries.length - 1];
    if (last) emit("LCP", last.startTime);
  });

  let clsValue = 0;
  safeObserve("layout-shift", (entries) => {
    for (const e of entries as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
      if (!e.hadRecentInput && typeof e.value === "number") {
        clsValue += e.value;
      }
    }
    emit("CLS", clsValue);
  });

  safeObserve("event", (entries) => {
    let maxDuration = collected.get("INP")?.value ?? 0;
    for (const e of entries) {
      if (e.duration > maxDuration) maxDuration = e.duration;
    }
    if (maxDuration > 0) emit("INP", maxDuration);
  });
}
