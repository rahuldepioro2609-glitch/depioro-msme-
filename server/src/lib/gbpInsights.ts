export interface GbpInsightDay {
  date: string;
  views: number;
  calls: number;
  directions: number;
  website: number;
}

export interface GbpInsightTotals {
  views: number;
  calls: number;
  directions: number;
  website: number;
  actions: number;
}

export interface GbpInsightDeltas {
  views: number | null;
  calls: number | null;
  directions: number | null;
  website: number | null;
  actions: number | null;
}

export interface GbpPeriodComparison {
  totals: GbpInsightTotals;
  previousTotals: GbpInsightTotals;
  deltas: GbpInsightDeltas;
  actionRatePct: number;
  peakDay: { date: string; views: number; actions: number } | null;
  highlights: string[];
}

export function sumInsightDays(days: GbpInsightDay[]): GbpInsightTotals {
  let views = 0;
  let calls = 0;
  let directions = 0;
  let website = 0;
  for (const d of days) {
    views += d.views;
    calls += d.calls;
    directions += d.directions;
    website += d.website;
  }
  return { views, calls, directions, website, actions: calls + directions + website };
}

function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) {
    if (current === 0) return null;
    return 100;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computePeriodComparison(
  currentDays: GbpInsightDay[],
  previousDays: GbpInsightDay[],
): GbpPeriodComparison {
  const totals = sumInsightDays(currentDays);
  const previousTotals = sumInsightDays(previousDays);

  const deltas: GbpInsightDeltas = {
    views: pctDelta(totals.views, previousTotals.views),
    calls: pctDelta(totals.calls, previousTotals.calls),
    directions: pctDelta(totals.directions, previousTotals.directions),
    website: pctDelta(totals.website, previousTotals.website),
    actions: pctDelta(totals.actions, previousTotals.actions),
  };

  const actionRatePct =
    totals.views > 0 ? Math.round((totals.actions / totals.views) * 1000) / 10 : 0;

  let peakDay: { date: string; views: number; actions: number } | null = null;
  for (const d of currentDays) {
    const actions = d.calls + d.directions + d.website;
    if (
      !peakDay ||
      actions > peakDay.actions ||
      (actions === peakDay.actions && d.views > peakDay.views)
    ) {
      if (actions > 0 || d.views > 0) {
        peakDay = { date: d.date, views: d.views, actions };
      }
    }
  }

  const highlights: string[] = [];
  if (deltas.views != null) {
    highlights.push(
      deltas.views >= 0
        ? `Profile views grew +${deltas.views}% compared to the previous period.`
        : `Profile views dipped ${deltas.views}% vs the previous period — posting weekly offers can lift visibility.`,
    );
  }
  if (totals.actions > 0) {
    const drivers: Array<[string, number]> = [
      ["Calls", totals.calls],
      ["Direction requests", totals.directions],
      ["Website clicks", totals.website],
    ];
    drivers.sort((a, b) => b[1] - a[1]);
    const topShare = Math.round((drivers[0][1] / totals.actions) * 100);
    highlights.push(`${drivers[0][0]} drove ${topShare}% of your ${totals.actions} customer actions (${actionRatePct}% action rate).`);
  }
  if (peakDay) {
    highlights.push(`Peak day was ${peakDay.date} with ${peakDay.views} views and ${peakDay.actions} customer actions.`);
  }

  return {
    totals,
    previousTotals,
    deltas,
    actionRatePct,
    peakDay,
    highlights: highlights.slice(0, 3),
  };
}

export function formatGbpInsightsCsv(series: GbpInsightDay[]): string {
  const lines = ["Date,Views,Calls,Directions,Website Clicks,Total Actions"];
  for (const d of series) {
    const actions = d.calls + d.directions + d.website;
    lines.push([d.date, d.views, d.calls, d.directions, d.website, actions].join(","));
  }
  return lines.join("\r\n");
}
