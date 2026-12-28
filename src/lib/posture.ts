import { POSTURE_AIDS, POSTURE_POSITIONS } from './logMeta';
import { dayKey } from './time';
import type { AnyLog, PostureData } from './types';

export type PostureQuality = PostureData['quality'];

export interface PostureAidStat {
  aid: string;
  label: string;
  count: number;
  sharePct: number;
}

export interface PosturePositionStat {
  position: string;
  label: string;
  color: string;
  count: number;
  sharePct: number;
  totalMin: number;
  avgMin: number | null;
  durationCount: number;
  goodCount: number;
  fairCount: number;
  poorCount: number;
  goodPct: number;
  avgPainDuring: number | null;
  painCount: number;
  aids: PostureAidStat[];
}

export interface PostureQualityStat {
  quality: PostureQuality;
  label: string;
  color: string;
  count: number;
  sharePct: number;
}

export interface PostureSummary {
  totalChecks: number;
  totalMin: number;
  avgMin: number | null;
  durationCount: number;
  goodCount: number;
  fairCount: number;
  poorCount: number;
  goodPct: number;
  avgPainDuring: number | null;
  painCount: number;
  topPosition: PosturePositionStat | null;
  topAid: PostureAidStat | null;
  positions: PosturePositionStat[];
  qualities: PostureQualityStat[];
  aids: PostureAidStat[];
}

export interface PostureTimelinePoint {
  label: string;
  checks: number;
  totalMin: number;
  avgMin: number | null;
  durationCount: number;
  goodPct: number | null;
  avgPainDuring: number | null;
  painCount: number;
  positions: string[];
  aids: string[];
}

const POSITION_COLORS = ['#0891b2', '#0284c7', '#0d9488', '#4f46e5', '#7c3aed', '#d97706', '#e11d48'];
const QUALITY_ORDER: Array<{ quality: PostureQuality; label: string; color: string }> = [
  { quality: 'good', label: 'Good', color: '#059669' },
  { quality: 'fair', label: 'Fair', color: '#d97706' },
  { quality: 'poor', label: 'Poor', color: '#dc2626' },
];

function isValidNumber(v: unknown): v is number {
  return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v);
}

function round1(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

function pct(sum: number, count: number): number {
  return count > 0 ? Math.round((sum / count) * 100) : 0;
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : 'Other';
}

export function getPosturePositionLabel(position: string): string {
  const key = (position || '').trim().toLowerCase();
  return POSTURE_POSITIONS.find((p) => p.value === key)?.label ?? cap(key);
}

export function getPosturePositionColor(position: string): string {
  const idx = POSTURE_POSITIONS.findIndex((p) => p.value === (position || '').trim().toLowerCase());
  return idx >= 0 ? POSITION_COLORS[idx % POSITION_COLORS.length] : '#64748b';
}

export function getPostureAidLabel(aid: string): string {
  const key = (aid || '').trim().toLowerCase();
  return POSTURE_AIDS.find((a) => a.value === key)?.label ?? cap(key);
}

export function getPostureQualityColor(quality: string): string {
  return QUALITY_ORDER.find((q) => q.quality === quality)?.color ?? '#64748b';
}

function uniqueAids(aids: unknown): string[] {
  if (!Array.isArray(aids)) return [];
  const seen = new Set<string>();
  for (const a of aids) {
    if (typeof a !== 'string') continue;
    const key = a.trim().toLowerCase();
    if (key) seen.add(key);
  }
  return [...seen];
}

function formatIntradayLabel(at: string, days: number): string {
  const dt = new Date(at);
  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
}

interface PositionAgg {
  count: number;
  minSum: number;
  durationCount: number;
  goodCount: number;
  fairCount: number;
  poorCount: number;
  painSum: number;
  painCount: number;
  aidCounts: Map<string, number>;
}

function emptyPositionAgg(): PositionAgg {
  return {
    count: 0,
    minSum: 0,
    durationCount: 0,
    goodCount: 0,
    fairCount: 0,
    poorCount: 0,
    painSum: 0,
    painCount: 0,
    aidCounts: new Map(),
  };
}

function aidStats(aidCounts: Map<string, number>, totalChecks: number): PostureAidStat[] {
  return [...aidCounts.entries()]
    .map(([aid, count]) => ({ aid, label: getPostureAidLabel(aid), count, sharePct: pct(count, totalChecks) }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label)));
}

export function buildPostureStats(windowLogs: AnyLog[]): PostureSummary {
  const positionAgg = new Map<string, PositionAgg>();
  const globalAidCounts = new Map<string, number>();
  let totalChecks = 0;
  let totalMin = 0;
  let durationCount = 0;
  let goodCount = 0;
  let fairCount = 0;
  let poorCount = 0;
  let painSum = 0;
  let painCount = 0;

  for (const l of windowLogs) {
    if (l.type !== 'posture') continue;
    const d = l.data as PostureData;
    const position = (d.position || '').trim().toLowerCase() || 'other';
    const aids = uniqueAids(d.aids);

    totalChecks += 1;
    let agg = positionAgg.get(position);
    if (!agg) {
      agg = emptyPositionAgg();
      positionAgg.set(position, agg);
    }
    agg.count += 1;

    if (isValidNumber(d.durationMin) && d.durationMin >= 0) {
      totalMin += d.durationMin;
      durationCount += 1;
      agg.minSum += d.durationMin;
      agg.durationCount += 1;
    }
    if (d.quality === 'good') {
      goodCount += 1;
      agg.goodCount += 1;
    } else if (d.quality === 'fair') {
      fairCount += 1;
      agg.fairCount += 1;
    } else if (d.quality === 'poor') {
      poorCount += 1;
      agg.poorCount += 1;
    }
    if (isValidNumber(d.painDuring) && d.painDuring >= 0 && d.painDuring <= 10) {
      painSum += d.painDuring;
      painCount += 1;
      agg.painSum += d.painDuring;
      agg.painCount += 1;
    }
    for (const aid of aids) {
      globalAidCounts.set(aid, (globalAidCounts.get(aid) ?? 0) + 1);
      agg.aidCounts.set(aid, (agg.aidCounts.get(aid) ?? 0) + 1);
    }
  }

  const aids = aidStats(globalAidCounts, totalChecks);
  const positions: PosturePositionStat[] = [...positionAgg.entries()].map(([position, agg]) => ({
    position,
    label: getPosturePositionLabel(position),
    color: getPosturePositionColor(position),
    count: agg.count,
    sharePct: pct(agg.count, totalChecks),
    totalMin: Math.round(agg.minSum),
    avgMin: round1(agg.minSum, agg.durationCount),
    durationCount: agg.durationCount,
    goodCount: agg.goodCount,
    fairCount: agg.fairCount,
    poorCount: agg.poorCount,
    goodPct: pct(agg.goodCount, agg.count),
    avgPainDuring: round1(agg.painSum, agg.painCount),
    painCount: agg.painCount,
    aids: aidStats(agg.aidCounts, agg.count),
  }));

  positions.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (b.totalMin !== a.totalMin) return b.totalMin - a.totalMin;
    return a.label.localeCompare(b.label);
  });

  const qualities: PostureQualityStat[] = QUALITY_ORDER.map((q) => {
    const count = q.quality === 'good' ? goodCount : q.quality === 'fair' ? fairCount : poorCount;
    return { ...q, count, sharePct: pct(count, totalChecks) };
  });

  return {
    totalChecks,
    totalMin: Math.round(totalMin),
    avgMin: round1(totalMin, durationCount),
    durationCount,
    goodCount,
    fairCount,
    poorCount,
    goodPct: pct(goodCount, totalChecks),
    avgPainDuring: round1(painSum, painCount),
    painCount,
    topPosition: positions[0] ?? null,
    topAid: aids[0] ?? null,
    positions,
    qualities,
    aids,
  };
}

interface TimelineBucket {
  label: string;
  checks: number;
  minSum: number;
  durationCount: number;
  goodCount: number;
  painSum: number;
  painCount: number;
  positions: Set<string>;
  aids: Set<string>;
}

function createBucket(label: string): TimelineBucket {
  return {
    label,
    checks: 0,
    minSum: 0,
    durationCount: 0,
    goodCount: 0,
    painSum: 0,
    painCount: 0,
    positions: new Set(),
    aids: new Set(),
  };
}

function addToBucket(b: TimelineBucket, d: PostureData): void {
  b.checks += 1;
  b.positions.add(getPosturePositionLabel((d.position || '').trim().toLowerCase() || 'other'));
  if (d.quality === 'good') b.goodCount += 1;
  if (isValidNumber(d.durationMin) && d.durationMin >= 0) {
    b.minSum += d.durationMin;
    b.durationCount += 1;
  }
  if (isValidNumber(d.painDuring) && d.painDuring >= 0 && d.painDuring <= 10) {
    b.painSum += d.painDuring;
    b.painCount += 1;
  }
  for (const aid of uniqueAids(d.aids)) {
    b.aids.add(getPostureAidLabel(aid));
  }
}

function finalizeBucket(b: TimelineBucket): PostureTimelinePoint {
  return {
    label: b.label,
    checks: b.checks,
    totalMin: Math.round(b.minSum),
    avgMin: round1(b.minSum, b.durationCount),
    durationCount: b.durationCount,
    goodPct: b.checks > 0 ? pct(b.goodCount, b.checks) : null,
    avgPainDuring: round1(b.painSum, b.painCount),
    painCount: b.painCount,
    positions: [...b.positions].sort((a, b2) => a.localeCompare(b2)),
    aids: [...b.aids].sort((a, b2) => a.localeCompare(b2)),
  };
}

export function buildPostureTimeline(
  windowLogs: AnyLog[],
  dayKeys: string[],
  days: number,
): PostureTimelinePoint[] {
  const items = windowLogs
    .filter((l) => l.type === 'posture')
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (days > 3) {
    const map = new Map<string, TimelineBucket>();
    for (const k of dayKeys) {
      map.set(k, createBucket(k.slice(5)));
    }
    for (const l of items) {
      const b = map.get(dayKey(l.at));
      if (!b) continue;
      addToBucket(b, l.data as PostureData);
    }
    return dayKeys.map((k) => finalizeBucket(map.get(k)!));
  }

  if (items.length === 0) {
    return dayKeys.map((k) => finalizeBucket(createBucket(k.slice(5))));
  }

  const buckets = new Map<string, TimelineBucket>();
  for (const l of items) {
    const label = formatIntradayLabel(l.at, days);
    let b = buckets.get(label);
    if (!b) {
      b = createBucket(label);
      buckets.set(label, b);
    }
    addToBucket(b, l.data as PostureData);
  }
  return [...buckets.values()].map(finalizeBucket);
}
