import { MGMT_METHODS } from './logMeta';
import { dayKey } from './time';
import type { AnyLog, PainMgmtData } from './types';

export interface PainMgmtMethodStat {
  method: string;
  label: string;
  color: string;
  count: number;
  sharePct: number;
  totalMin: number;
  avgMin: number | null;
  durationCount: number;
  avgEffectiveness: number | null;
  effectivenessCount: number;
}

export interface PainMgmtTimelinePoint {
  label: string;
  sessions: number;
  totalMin: number;
  avgEffectiveness: number | null;
  methods: string[];
}

export interface PainMgmtSummary {
  totalSessions: number;
  totalMin: number;
  avgMin: number | null;
  durationCount: number;
  avgEffectiveness: number | null;
  effectivenessCount: number;
  topMethod: PainMgmtMethodStat | null;
  mostEffective: PainMgmtMethodStat | null;
  methods: PainMgmtMethodStat[];
}

function isValidNumber(v: unknown): v is number {
  return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v);
}

function round1(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

export function getPainMgmtLabel(method: string): string {
  const match = MGMT_METHODS.find((m) => m.value.toLowerCase() === method.toLowerCase());
  if (match) return match.label;
  return method ? method[0].toUpperCase() + method.slice(1) : 'Other';
}

export function getPainMgmtColor(effectiveness: number | null): string {
  if (effectiveness === null) return '#db2777'; // pink-600
  if (effectiveness >= 7) return '#059669'; // emerald-600
  if (effectiveness >= 4) return '#0284c7'; // sky-600
  return '#d97706'; // amber-600
}

function formatIntradayLabel(at: string, days: number): string {
  const dt = new Date(at);
  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
}

export function buildPainMgmtStats(windowLogs: AnyLog[]): PainMgmtSummary {
  const methodAgg = new Map<
    string,
    {
      count: number;
      minSum: number;
      durCount: number;
      effSum: number;
      effCount: number;
    }
  >();

  let totalSessions = 0;
  let totalMin = 0;
  let durationCount = 0;
  let effSum = 0;
  let effectivenessCount = 0;

  for (const l of windowLogs) {
    if (l.type !== 'painMgmt') continue;
    const d = l.data as PainMgmtData;
    const method = (d.method || 'other').trim() || 'other';

    totalSessions += 1;
    let cur = methodAgg.get(method);
    if (!cur) {
      cur = { count: 0, minSum: 0, durCount: 0, effSum: 0, effCount: 0 };
      methodAgg.set(method, cur);
    }
    cur.count += 1;

    if (isValidNumber(d.durationMin) && d.durationMin >= 0) {
      totalMin += d.durationMin;
      durationCount += 1;
      cur.minSum += d.durationMin;
      cur.durCount += 1;
    }

    if (isValidNumber(d.effectiveness) && d.effectiveness >= 0 && d.effectiveness <= 10) {
      effSum += d.effectiveness;
      effectivenessCount += 1;
      cur.effSum += d.effectiveness;
      cur.effCount += 1;
    }
  }

  const methods: PainMgmtMethodStat[] = [...methodAgg.entries()].map(([method, agg]) => {
    const avgEffectiveness = round1(agg.effSum, agg.effCount);
    return {
      method,
      label: getPainMgmtLabel(method),
      color: getPainMgmtColor(avgEffectiveness),
      count: agg.count,
      sharePct: totalSessions > 0 ? Math.round((agg.count / totalSessions) * 100) : 0,
      totalMin: Math.round(agg.minSum),
      avgMin: round1(agg.minSum, agg.durCount),
      durationCount: agg.durCount,
      avgEffectiveness,
      effectivenessCount: agg.effCount,
    };
  });

  methods.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const effA = a.avgEffectiveness ?? -1;
    const effB = b.avgEffectiveness ?? -1;
    if (effB !== effA) return effB - effA;
    return a.label.localeCompare(b.label);
  });

  const rated = methods.filter((m) => m.avgEffectiveness !== null);
  rated.sort((a, b) => {
    if ((b.avgEffectiveness ?? -1) !== (a.avgEffectiveness ?? -1)) {
      return (b.avgEffectiveness ?? -1) - (a.avgEffectiveness ?? -1);
    }
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label);
  });

  return {
    totalSessions,
    totalMin: Math.round(totalMin),
    avgMin: round1(totalMin, durationCount),
    durationCount,
    avgEffectiveness: round1(effSum, effectivenessCount),
    effectivenessCount,
    topMethod: methods[0] ?? null,
    mostEffective: rated[0] ?? null,
    methods,
  };
}

export function buildPainMgmtTimeline(
  windowLogs: AnyLog[],
  dayKeys: string[],
  days: number,
): PainMgmtTimelinePoint[] {
  interface Bucket {
    label: string;
    sessions: number;
    minSum: number;
    effSum: number;
    effCount: number;
    methods: Set<string>;
  }

  const create = (label: string): Bucket => ({
    label,
    sessions: 0,
    minSum: 0,
    effSum: 0,
    effCount: 0,
    methods: new Set(),
  });

  const add = (b: Bucket, d: PainMgmtData) => {
    b.sessions += 1;
    b.methods.add(getPainMgmtLabel((d.method || 'other').trim() || 'other'));
    if (isValidNumber(d.durationMin) && d.durationMin >= 0) {
      b.minSum += d.durationMin;
    }
    if (isValidNumber(d.effectiveness) && d.effectiveness >= 0 && d.effectiveness <= 10) {
      b.effSum += d.effectiveness;
      b.effCount += 1;
    }
  };

  const finalize = (b: Bucket): PainMgmtTimelinePoint => ({
    label: b.label,
    sessions: b.sessions,
    totalMin: Math.round(b.minSum),
    avgEffectiveness: round1(b.effSum, b.effCount),
    methods: [...b.methods],
  });

  if (days > 3) {
    const map = new Map<string, Bucket>();
    for (const k of dayKeys) {
      map.set(k, create(k.slice(5)));
    }
    const sorted = windowLogs
      .filter((l) => l.type === 'painMgmt')
      .slice()
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

    for (const l of sorted) {
      const b = map.get(dayKey(l.at));
      if (!b) continue;
      add(b, l.data as PainMgmtData);
    }
    return dayKeys.map((k) => finalize(map.get(k)!));
  }

  const items = windowLogs
    .filter((l) => l.type === 'painMgmt')
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (items.length === 0) {
    return dayKeys.map((k) => finalize(create(k.slice(5))));
  }

  const buckets = new Map<string, Bucket>();
  for (const l of items) {
    const label = formatIntradayLabel(l.at, days);
    let b = buckets.get(label);
    if (!b) {
      b = create(label);
      buckets.set(label, b);
    }
    add(b, l.data as PainMgmtData);
  }
  return [...buckets.values()].map(finalize);
}
