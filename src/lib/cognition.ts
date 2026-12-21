import { dayKey } from './time';
import { isPainMedKind, type AnyLog, type CognitionData, type MedData, type Medication, type MoodData } from './types';

export type MedOverlayFilter = 'off' | 'pain' | `kind:${string}`;

export interface MoodPoint {
  label: string;
  mood: number | null;
}

export interface CognitionPoint {
  label: string;
  focus: number | null;
  clarity: number | null; // 6 - brainFog (higher = clearer)
  rawBrainFog: number | null; // original 1-5 brainFog for tooltip
  memory: number | null;
  medCount: number | null; // null when overlay is 'off'
  medNames: string[];
}

export interface CognitionSummary {
  count: number;
  avgFocus: number | null;
  avgClarity: number | null;
  avgBrainFog: number | null;
  avgMemory: number | null;
}

export function clampScale1to5(v: number): number {
  return Math.min(5, Math.max(1, v));
}

/** Inverts stored brainFog (1 = Clear, 5 = Very foggy) to Clarity (1 = Very foggy, 5 = Clear). */
export function brainFogToClarity(brainFog: number): number {
  return Math.round((6 - clampScale1to5(brainFog)) * 10) / 10;
}

/** Maps integer Clarity slider (1–5) back to stored brainFog (1 = Clear, 5 = Very foggy). */
export function clarityToBrainFog(clarity: number): number {
  return Math.round(6 - clampScale1to5(clarity));
}

/**
 * Determines whether a logged medication counts as a pain reliever.
 * Current library setting takes precedence; falls back to log data, then kind heuristics.
 */
export function isPainRelieverMed(medData: MedData, medMap: Map<string, Medication>): boolean {
  const medDef = medMap.get(medData.medicationId);
  return (
    medDef?.isPainReliever ??
    medData.isPainReliever ??
    (isPainMedKind(medDef?.kind) && isPainMedKind(medData.kind))
  );
}

export function getMedKind(medData: MedData, medMap: Map<string, Medication>): string {
  return medMap.get(medData.medicationId)?.kind || medData.kind || 'Other';
}

export function getAvailableMedOverlayKinds(windowLogs: AnyLog[], meds: Medication[]): string[] {
  const medMap = new Map(meds.map((m) => [m.id, m]));
  const kinds = new Set<string>();
  for (const l of windowLogs) {
    if (l.type !== 'med') continue;
    const medData = l.data as MedData;
    if (!isPainRelieverMed(medData, medMap)) continue;
    kinds.add(getMedKind(medData, medMap));
  }
  return [...kinds].sort((a, b) => {
    if (a === 'Gabapentinoid') return -1;
    if (b === 'Gabapentinoid') return 1;
    return a.localeCompare(b);
  });
}

export function matchesMedOverlayFilter(
  medData: MedData,
  medMap: Map<string, Medication>,
  filter: MedOverlayFilter,
): boolean {
  if (filter === 'off') return false;
  if (!isPainRelieverMed(medData, medMap)) return false;
  if (filter === 'pain') return true;
  if (filter.startsWith('kind:')) return getMedKind(medData, medMap) === filter.slice(5);
  return false;
}

function round1(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

function formatIntradayLabel(at: string, days: number): string {
  const dt = new Date(at);
  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
}

export function buildMoodTimeline(
  windowLogs: AnyLog[],
  daily: Array<{ label: string; mood: number | null }>,
  days: number,
): MoodPoint[] {
  if (days > 3) return daily.map((d) => ({ label: d.label, mood: d.mood }));
  const items = windowLogs
    .filter((l) => l.type === 'mood')
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (items.length === 0) return daily.map((d) => ({ label: d.label, mood: d.mood }));

  return items.map((l) => ({
    label: formatIntradayLabel(l.at, days),
    mood: (l.data as MoodData).score,
  }));
}

interface CogBucket {
  label: string;
  focusSum: number;
  focusCount: number;
  fogSum: number;
  fogCount: number;
  memSum: number;
  memCount: number;
  medCount: number;
  medNames: Set<string>;
}

function createBucket(label: string): CogBucket {
  return {
    label,
    focusSum: 0,
    focusCount: 0,
    fogSum: 0,
    fogCount: 0,
    memSum: 0,
    memCount: 0,
    medCount: 0,
    medNames: new Set(),
  };
}

function addCogToBucket(b: CogBucket, c: CognitionData) {
  if (typeof c.focus === 'number') {
    b.focusSum += c.focus;
    b.focusCount += 1;
  }
  if (typeof c.brainFog === 'number') {
    b.fogSum += c.brainFog;
    b.fogCount += 1;
  }
  if (typeof c.memory === 'number') {
    b.memSum += c.memory;
    b.memCount += 1;
  }
}

function addMedToBucket(b: CogBucket, medData: MedData, medMap: Map<string, Medication>) {
  b.medCount += 1;
  const label = medData.medicationName || medMap.get(medData.medicationId)?.name || 'Medication';
  b.medNames.add(label);
}

function finalizeBucket(b: CogBucket, showMeds: boolean): CognitionPoint {
  const avgRawFog = round1(b.fogSum, b.fogCount);
  return {
    label: b.label,
    focus: round1(b.focusSum, b.focusCount),
    clarity: avgRawFog !== null ? brainFogToClarity(avgRawFog) : null,
    rawBrainFog: avgRawFog,
    memory: round1(b.memSum, b.memCount),
    medCount: showMeds ? b.medCount : null,
    medNames: showMeds ? [...b.medNames] : [],
  };
}

export function buildCognitionTimeline(
  windowLogs: AnyLog[],
  dayKeys: string[],
  days: number,
  meds: Medication[],
  medFilter: MedOverlayFilter,
): CognitionPoint[] {
  const medMap = new Map(meds.map((m) => [m.id, m]));
  const showMeds = medFilter !== 'off';

  if (days > 3) {
    const map = new Map<string, CogBucket>();
    for (const k of dayKeys) {
      map.set(k, createBucket(k.slice(5)));
    }

    const sorted = windowLogs.slice().sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    for (const l of sorted) {
      const b = map.get(dayKey(l.at));
      if (!b) continue;
      if (l.type === 'cognition') {
        addCogToBucket(b, l.data as CognitionData);
      } else if (showMeds && l.type === 'med') {
        const md = l.data as MedData;
        if (matchesMedOverlayFilter(md, medMap, medFilter)) {
          addMedToBucket(b, md, medMap);
        }
      }
    }

    return dayKeys.map((k) => finalizeBucket(map.get(k)!, showMeds));
  }

  // Intraday mode (days <= 3): keep chronological timestamped points, merging events sharing the same minute label
  const items = windowLogs
    .filter((l) => l.type === 'cognition' || (showMeds && l.type === 'med' && matchesMedOverlayFilter(l.data as MedData, medMap, medFilter)))
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (items.length === 0) {
    return dayKeys.map((k) => finalizeBucket(createBucket(k.slice(5)), showMeds));
  }

  const buckets = new Map<string, CogBucket>();
  for (const l of items) {
    const label = formatIntradayLabel(l.at, days);
    let b = buckets.get(label);
    if (!b) {
      b = createBucket(label);
      buckets.set(label, b);
    }
    if (l.type === 'cognition') {
      addCogToBucket(b, l.data as CognitionData);
    } else if (l.type === 'med') {
      addMedToBucket(b, l.data as MedData, medMap);
    }
  }

  return [...buckets.values()].map((b) => finalizeBucket(b, showMeds));
}

export function summarizeCognitionWindow(windowLogs: AnyLog[]): CognitionSummary {
  let count = 0;
  let focusSum = 0;
  let focusCount = 0;
  let fogSum = 0;
  let fogCount = 0;
  let memSum = 0;
  let memCount = 0;

  for (const l of windowLogs) {
    if (l.type !== 'cognition') continue;
    const c = l.data as CognitionData;
    count += 1;
    if (typeof c.focus === 'number') {
      focusSum += c.focus;
      focusCount += 1;
    }
    if (typeof c.brainFog === 'number') {
      fogSum += c.brainFog;
      fogCount += 1;
    }
    if (typeof c.memory === 'number') {
      memSum += c.memory;
      memCount += 1;
    }
  }

  const avgBrainFog = round1(fogSum, fogCount);
  return {
    count,
    avgFocus: round1(focusSum, focusCount),
    avgClarity: avgBrainFog !== null ? brainFogToClarity(avgBrainFog) : null,
    avgBrainFog,
    avgMemory: round1(memSum, memCount),
  };
}
