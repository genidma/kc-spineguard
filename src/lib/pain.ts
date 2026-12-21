import { isPainRelieverMed } from './cognition';
import { BODY_REGIONS, PAIN_QUALITIES, PAIN_TRIGGERS } from './logMeta';
import { dayKey } from './time';
import type { AnyLog, MedData, Medication, PainData, PainType } from './types';

export interface PainTimelinePoint {
  label: string;
  avgPain: number | null;
  maxPain: number | null;
  medCount: number;
  painCount: number;
  painTypes: PainType[];
  locations: string[];
  qualities: string[];
  triggers: string[];
  medNames: string[];
}

export interface PainTypeStat {
  type: PainType;
  label: string;
  color: string;
  count: number;
  sharePct: number;
  avgIntensity: number;
  maxIntensity: number;
}

export interface PainLocationStat {
  key: string;
  region: string;
  side: 'left' | 'right' | 'center';
  label: string;
  count: number;
  sharePct: number;
  avgIntensity: number;
  maxIntensity: number;
}

export interface PainTagStat {
  value: string;
  label: string;
  count: number;
  sharePct: number;
  avgIntensity: number;
}

export interface PainBreakdowns {
  totalPainLogs: number;
  taggedLocationsCount: number;
  taggedQualitiesCount: number;
  taggedTriggersCount: number;
  byType: PainTypeStat[];
  byLocation: PainLocationStat[];
  locationMap: Record<string, PainLocationStat>;
  byQuality: PainTagStat[];
  byTrigger: PainTagStat[];
}

export interface PainSliceLocationStat {
  count: number;
  avgIntensity: number;
  maxIntensity: number;
}

export interface PainLocationSlice {
  id: string;
  label: string;
  painCount: number;
  avgIntensity: number;
  maxIntensity: number;
  byLocation: Record<string, PainSliceLocationStat>;
}

export interface ActiveLocationMeta {
  key: string;
  region: string;
  side: 'left' | 'right' | 'center';
  label: string;
}

export interface PainLocationTimeline {
  mode: 'intraday' | 'daily' | 'weekly';
  slices: PainLocationSlice[];
  activeLocations: ActiveLocationMeta[];
}

const PAIN_TYPE_META: Record<PainType, { label: string; color: string }> = {
  chronic: { label: 'Chronic (baseline)', color: '#0051ae' },
  flare: { label: 'Flare-up', color: '#dc2626' },
  acute: { label: 'Acute / new', color: '#f97316' },
};

const REGION_ORDER = new Map(BODY_REGIONS.map((r, i) => [r.value, i]));

function round1(sum: number, count: number): number {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : 0;
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function formatIntradayLabel(at: string, days: number): string {
  const dt = new Date(at);
  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
}

function parseLocationKey(raw: string): ActiveLocationMeta {
  const [region, rawSide] = raw.split(':');
  const side: 'left' | 'right' | 'center' =
    rawSide === 'left' ? 'left' : rawSide === 'right' ? 'right' : 'center';
  const regionName = BODY_REGIONS.find((r) => r.value === region)?.label ?? cap(region);
  const label = side === 'left' ? `${regionName} (L)` : side === 'right' ? `${regionName} (R)` : regionName;
  return { key: raw, region, side, label };
}

export function formatLocationLabel(raw: string): string {
  return parseLocationKey(raw).label;
}

function compareAnatomical(a: ActiveLocationMeta, b: ActiveLocationMeta): number {
  const rA = REGION_ORDER.get(a.region) ?? 99;
  const rB = REGION_ORDER.get(b.region) ?? 99;
  if (rA !== rB) return rA - rB;
  const sideRank = { left: 0, right: 1, center: 2 };
  if (sideRank[a.side] !== sideRank[b.side]) return sideRank[a.side] - sideRank[b.side];
  return a.label.localeCompare(b.label);
}

function qualityLabel(q: string): string {
  return PAIN_QUALITIES.find((x) => x.value === q)?.label ?? cap(q);
}

function triggerLabel(t: string): string {
  return PAIN_TRIGGERS.find((x) => x.value === t)?.label ?? cap(t);
}

function normalizeStringArray(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Returns exactly `days` chronological local YYYY-MM-DD keys ending at `now`.
 * Pairing this with `filterLogsInWindow` prevents `daysAgoIso` midnight off-by-one drift
 * between KPI summaries and plotted daily buckets.
 */
export function buildWindowDayKeys(days: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  const count = Math.max(1, Math.floor(days));
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    keys.push(dayKey(d));
  }
  return keys;
}

export function filterLogsInWindow(logs: AnyLog[], dayKeys: string[]): AnyLog[] {
  const keySet = new Set(dayKeys);
  return logs.filter((l) => keySet.has(dayKey(l.at)));
}

export function buildPainTimeline(
  windowLogs: AnyLog[],
  dayKeys: string[],
  days: number,
  meds: Medication[],
): PainTimelinePoint[] {
  const medMap = new Map(meds.map((m) => [m.id, m]));

  interface Bucket {
    label: string;
    painSum: number;
    painMax: number | null;
    painCount: number;
    medCount: number;
    painTypes: Set<PainType>;
    locations: Set<string>;
    qualities: Set<string>;
    triggers: Set<string>;
    medNames: Set<string>;
  }

  const create = (label: string): Bucket => ({
    label,
    painSum: 0,
    painMax: null,
    painCount: 0,
    medCount: 0,
    painTypes: new Set(),
    locations: new Set(),
    qualities: new Set(),
    triggers: new Set(),
    medNames: new Set(),
  });

  const addPain = (b: Bucket, d: PainData) => {
    const v = d.intensity;
    b.painSum += v;
    b.painCount += 1;
    b.painMax = b.painMax === null ? v : Math.max(b.painMax, v);
    if (d.painType) b.painTypes.add(d.painType);
    for (const loc of normalizeStringArray(d.locations)) b.locations.add(formatLocationLabel(loc));
    for (const q of normalizeStringArray(d.qualities)) b.qualities.add(qualityLabel(q));
    for (const t of normalizeStringArray(d.triggers)) b.triggers.add(triggerLabel(t));
  };

  const addMed = (b: Bucket, md: MedData) => {
    b.medCount += 1;
    b.medNames.add(md.medicationName || medMap.get(md.medicationId)?.name || 'Medication');
  };

  const finalize = (b: Bucket): PainTimelinePoint => ({
    label: b.label,
    avgPain: b.painCount > 0 ? round1(b.painSum, b.painCount) : null,
    maxPain: b.painMax,
    medCount: b.medCount,
    painCount: b.painCount,
    painTypes: [...b.painTypes],
    locations: [...b.locations],
    qualities: [...b.qualities],
    triggers: [...b.triggers],
    medNames: [...b.medNames],
  });

  if (days > 3) {
    const map = new Map<string, Bucket>();
    for (const k of dayKeys) {
      map.set(k, create(k.slice(5)));
    }
    const sorted = windowLogs.slice().sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    for (const l of sorted) {
      const b = map.get(dayKey(l.at));
      if (!b) continue;
      if (l.type === 'pain') {
        addPain(b, l.data as PainData);
      } else if (l.type === 'med' && isPainRelieverMed(l.data as MedData, medMap)) {
        addMed(b, l.data as MedData);
      }
    }
    return dayKeys.map((k) => finalize(map.get(k)!));
  }

  const items = windowLogs
    .filter((l) => l.type === 'pain' || (l.type === 'med' && isPainRelieverMed(l.data as MedData, medMap)))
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
    if (l.type === 'pain') addPain(b, l.data as PainData);
    else if (l.type === 'med') addMed(b, l.data as MedData);
  }
  return [...buckets.values()].map(finalize);
}

export function buildPainBreakdowns(windowLogs: AnyLog[]): PainBreakdowns {
  const typeAgg = new Map<PainType, { count: number; sum: number; max: number }>();
  const locAgg = new Map<string, { count: number; sum: number; max: number }>();
  const qualAgg = new Map<string, { count: number; sum: number }>();
  const trigAgg = new Map<string, { count: number; sum: number }>();

  let totalPainLogs = 0;
  let taggedLocationsCount = 0;
  let taggedQualitiesCount = 0;
  let taggedTriggersCount = 0;

  for (const l of windowLogs) {
    if (l.type !== 'pain') continue;
    const d = l.data as PainData;
    const intensity = d.intensity;
    totalPainLogs += 1;

    const pt: PainType = d.painType === 'flare' || d.painType === 'acute' ? d.painType : 'chronic';
    const tCur = typeAgg.get(pt) ?? { count: 0, sum: 0, max: intensity };
    tCur.count += 1;
    tCur.sum += intensity;
    tCur.max = Math.max(tCur.max, intensity);
    typeAgg.set(pt, tCur);

    const locs = normalizeStringArray(d.locations);
    if (locs.length > 0) taggedLocationsCount += 1;
    for (const loc of locs) {
      const cur = locAgg.get(loc) ?? { count: 0, sum: 0, max: intensity };
      cur.count += 1;
      cur.sum += intensity;
      cur.max = Math.max(cur.max, intensity);
      locAgg.set(loc, cur);
    }

    const quals = normalizeStringArray(d.qualities);
    if (quals.length > 0) taggedQualitiesCount += 1;
    for (const q of quals) {
      const cur = qualAgg.get(q) ?? { count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += intensity;
      qualAgg.set(q, cur);
    }

    const trigs = normalizeStringArray(d.triggers);
    if (trigs.length > 0) taggedTriggersCount += 1;
    for (const t of trigs) {
      const cur = trigAgg.get(t) ?? { count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += intensity;
      trigAgg.set(t, cur);
    }
  }

  const pct = (n: number) => (totalPainLogs > 0 ? Math.round((n / totalPainLogs) * 100) : 0);

  const byType: PainTypeStat[] = (['chronic', 'flare', 'acute'] as PainType[])
    .filter((pt) => typeAgg.has(pt))
    .map((pt) => {
      const agg = typeAgg.get(pt)!;
      return {
        type: pt,
        label: PAIN_TYPE_META[pt].label,
        color: PAIN_TYPE_META[pt].color,
        count: agg.count,
        sharePct: pct(agg.count),
        avgIntensity: round1(agg.sum, agg.count),
        maxIntensity: agg.max,
      };
    })
    .sort((a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity);

  const byLocation: PainLocationStat[] = [...locAgg.entries()]
    .map(([key, agg]) => {
      const meta = parseLocationKey(key);
      return {
        ...meta,
        count: agg.count,
        sharePct: pct(agg.count),
        avgIntensity: round1(agg.sum, agg.count),
        maxIntensity: agg.max,
      };
    })
    .sort((a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity || compareAnatomical(a, b));

  const locationMap: Record<string, PainLocationStat> = {};
  for (const loc of byLocation) {
    locationMap[loc.key] = loc;
  }

  const byQuality: PainTagStat[] = [...qualAgg.entries()]
    .map(([value, agg]) => ({
      value,
      label: qualityLabel(value),
      count: agg.count,
      sharePct: pct(agg.count),
      avgIntensity: round1(agg.sum, agg.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity || a.label.localeCompare(b.label));

  const byTrigger: PainTagStat[] = [...trigAgg.entries()]
    .map(([value, agg]) => ({
      value,
      label: triggerLabel(value),
      count: agg.count,
      sharePct: pct(agg.count),
      avgIntensity: round1(agg.sum, agg.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgIntensity - a.avgIntensity || a.label.localeCompare(b.label));

  return {
    totalPainLogs,
    taggedLocationsCount,
    taggedQualitiesCount,
    taggedTriggersCount,
    byType,
    byLocation,
    locationMap,
    byQuality,
    byTrigger,
  };
}

function weekStartKey(dk: string, weekStart: 'monday' | 'sunday'): string {
  const dt = new Date(`${dk}T12:00:00`);
  const offset = weekStart === 'monday' ? (dt.getDay() + 6) % 7 : dt.getDay();
  dt.setDate(dt.getDate() - offset);
  return dayKey(dt);
}

export function buildPainLocationTimeline(
  windowLogs: AnyLog[],
  days: number,
  weekStart: 'monday' | 'sunday',
): PainLocationTimeline {
  const mode: PainLocationTimeline['mode'] = days <= 3 ? 'intraday' : days <= 30 ? 'daily' : 'weekly';
  const painLogs = windowLogs
    .filter((l) => l.type === 'pain')
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  interface SliceAgg {
    id: string;
    label: string;
    count: number;
    sum: number;
    max: number;
    locs: Map<string, { count: number; sum: number; max: number }>;
  }

  const slicesMap = new Map<string, SliceAgg>();
  const activeLocSet = new Set<string>();

  for (const l of painLogs) {
    const d = l.data as PainData;
    const dk = dayKey(l.at);
    const id =
      mode === 'intraday'
        ? formatIntradayLabel(l.at, days)
        : mode === 'daily'
          ? dk
          : weekStartKey(dk, weekStart);
    const label = mode === 'intraday' ? id : id.slice(5);

    let s = slicesMap.get(id);
    if (!s) {
      s = { id, label, count: 0, sum: 0, max: d.intensity, locs: new Map() };
      slicesMap.set(id, s);
    }
    s.count += 1;
    s.sum += d.intensity;
    s.max = Math.max(s.max, d.intensity);

    for (const loc of normalizeStringArray(d.locations)) {
      activeLocSet.add(loc);
      const cur = s.locs.get(loc) ?? { count: 0, sum: 0, max: d.intensity };
      cur.count += 1;
      cur.sum += d.intensity;
      cur.max = Math.max(cur.max, d.intensity);
      s.locs.set(loc, cur);
    }
  }

  const slices: PainLocationSlice[] = [...slicesMap.values()].map((s) => {
    const byLocation: Record<string, PainSliceLocationStat> = {};
    for (const [k, agg] of s.locs.entries()) {
      byLocation[k] = {
        count: agg.count,
        avgIntensity: round1(agg.sum, agg.count),
        maxIntensity: agg.max,
      };
    }
    return {
      id: s.id,
      label: s.label,
      painCount: s.count,
      avgIntensity: round1(s.sum, s.count),
      maxIntensity: s.max,
      byLocation,
    };
  });

  const activeLocations = [...activeLocSet].map(parseLocationKey).sort(compareAnatomical);

  return { mode, slices, activeLocations };
}
