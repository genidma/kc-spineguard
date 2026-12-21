import { dayKey } from './time';
import type { AnyLog, StretchData } from './types';

export interface StretchDeltaSummary {
  totalSessions: number;
  totalMin: number;
  totalSets: number;
  totalReps: number;
  completeDeltaCount: number;
  partialCount: number;
  missingCount: number;
  avgPainBefore: number | null;
  avgPainAfter: number | null;
  avgDelta: number | null; // painAfter - painBefore (negative = relief)
  improvedCount: number;
  unchangedCount: number;
  worsenedCount: number;
}

export interface StretchTypeStat {
  name: string;
  emoji: string;
  sessions: number;
  totalMin: number;
  avgDurationMin: number | null;
  totalSets: number;
  totalReps: number;
  completeDeltaCount: number;
  avgPainBefore: number | null;
  avgPainAfter: number | null;
  avgDelta: number | null;
}

export interface StretchDeltaPoint {
  label: string;
  painBefore: number;
  painAfter: number;
  delta: number;
  count: number;
}

export interface StretchWindowStats {
  summary: StretchDeltaSummary;
  byType: StretchTypeStat[];
}

function isValidPain(v: unknown): v is number {
  return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v) && v >= 0 && v <= 10;
}

function round1(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

function roundSigned1(v: number): number {
  const r = (v < 0 ? -Math.round(-v * 10) : Math.round(v * 10)) / 10;
  return Object.is(r, -0) ? 0 : r;
}

function formatIntradayLabel(at: string, days: number): string {
  const dt = new Date(at);
  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
}

function weekStartKey(dk: string, weekStart: 'monday' | 'sunday'): string {
  const dt = new Date(`${dk}T12:00:00`);
  const offset = weekStart === 'monday' ? (dt.getDay() + 6) % 7 : dt.getDay();
  dt.setDate(dt.getDate() - offset);
  return dayKey(dt);
}

/** Map stretch ID/name to a recognizable clinical emoji. */
export function getStretchEmoji(id?: string, name?: string): string {
  const s = `${id || ''} ${name || ''}`.toLowerCase();
  if (s.includes('squat') || s.includes('malasana')) return '🧘';
  if (s.includes('knee') && s.includes('chest')) return '🦵';
  if (s.includes('piriformis')) return '🎯';
  if (s.includes('nerve') || s.includes('glide') || s.includes('floss')) return '⚡';
  if (s.includes('twist')) return '🔄';
  if (s.includes('cat') || s.includes('cow')) return '🐈';
  if (s.includes('child')) return '🙇';
  if (s.includes('hamstring')) return '🎗️';
  if (s.includes('pelvic') || s.includes('tilt')) return '⚖️';
  if (s.includes('press') || s.includes('mckenzie')) return '🦭';
  return '🤸';
}

export function formatDeltaLabel(delta: number): string {
  if (delta < 0) return `${delta}`;
  if (delta > 0) return `+${delta}`;
  return '0';
}

export function buildStretchStats(windowLogs: AnyLog[]): StretchWindowStats {
  let totalSessions = 0;
  let totalMinRaw = 0;
  let totalSets = 0;
  let totalReps = 0;
  let completeDeltaCount = 0;
  let partialCount = 0;
  let missingCount = 0;
  let beforeSum = 0;
  let afterSum = 0;
  let improvedCount = 0;
  let unchangedCount = 0;
  let worsenedCount = 0;

  const typeAgg = new Map<
    string,
    {
      name: string;
      emoji: string;
      sessions: number;
      minSum: number;
      durCount: number;
      sets: number;
      reps: number;
      deltaCount: number;
      beforeSum: number;
      afterSum: number;
    }
  >();

  for (const l of windowLogs) {
    if (l.type !== 'stretch') continue;
    const sd = l.data as StretchData;
    const name = (sd.stretchName || '').trim() || 'Custom Stretch';
    const emoji = getStretchEmoji(sd.stretchId, name);
    const mins = typeof sd.durationSec === 'number' && sd.durationSec > 0 ? sd.durationSec / 60 : 0;
    const sets = typeof sd.sets === 'number' && sd.sets > 0 ? sd.sets : 0;
    const reps = typeof sd.reps === 'number' && sd.reps > 0 ? sd.reps : 0;

    totalSessions += 1;
    totalMinRaw += mins;
    totalSets += sets;
    totalReps += reps;

    let cur = typeAgg.get(name);
    if (!cur) {
      cur = {
        name,
        emoji,
        sessions: 0,
        minSum: 0,
        durCount: 0,
        sets: 0,
        reps: 0,
        deltaCount: 0,
        beforeSum: 0,
        afterSum: 0,
      };
      typeAgg.set(name, cur);
    }

    cur.sessions += 1;
    cur.minSum += mins;
    if (mins > 0) cur.durCount += 1;
    cur.sets += sets;
    cur.reps += reps;

    const hasBefore = isValidPain(sd.painBefore);
    const hasAfter = isValidPain(sd.painAfter);
    if (hasBefore && hasAfter) {
      completeDeltaCount += 1;
      beforeSum += sd.painBefore!;
      afterSum += sd.painAfter!;
      const delta = sd.painAfter! - sd.painBefore!;
      if (delta < 0) improvedCount += 1;
      else if (delta > 0) worsenedCount += 1;
      else unchangedCount += 1;

      cur.deltaCount += 1;
      cur.beforeSum += sd.painBefore!;
      cur.afterSum += sd.painAfter!;
    } else if (hasBefore || hasAfter) {
      partialCount += 1;
    } else {
      missingCount += 1;
    }
  }

  const avgPainBefore = round1(beforeSum, completeDeltaCount);
  const avgPainAfter = round1(afterSum, completeDeltaCount);
  const avgDelta =
    avgPainBefore !== null && avgPainAfter !== null
      ? roundSigned1(afterSum / completeDeltaCount - beforeSum / completeDeltaCount)
      : null;

  const byType: StretchTypeStat[] = [...typeAgg.values()]
    .map((t) => {
      const bAvg = round1(t.beforeSum, t.deltaCount);
      const aAvg = round1(t.afterSum, t.deltaCount);
      return {
        name: t.name,
        emoji: t.emoji,
        sessions: t.sessions,
        totalMin: Math.round(t.minSum * 10) / 10,
        avgDurationMin: round1(t.minSum, t.durCount),
        totalSets: t.sets,
        totalReps: t.reps,
        completeDeltaCount: t.deltaCount,
        avgPainBefore: bAvg,
        avgPainAfter: aAvg,
        avgDelta:
          t.deltaCount > 0 ? roundSigned1(t.afterSum / t.deltaCount - t.beforeSum / t.deltaCount) : null,
      };
    })
    .sort((a, b) => b.totalMin - a.totalMin || b.sessions - a.sessions || a.name.localeCompare(b.name));

  return {
    summary: {
      totalSessions,
      totalMin: Math.round(totalMinRaw * 10) / 10,
      totalSets,
      totalReps,
      completeDeltaCount,
      partialCount,
      missingCount,
      avgPainBefore,
      avgPainAfter,
      avgDelta,
      improvedCount,
      unchangedCount,
      worsenedCount,
    },
    byType,
  };
}

export function buildStretchDeltaTimeline(
  windowLogs: AnyLog[],
  days: number,
  weekStart: 'monday' | 'sunday',
): StretchDeltaPoint[] {
  const rated = windowLogs
    .filter((l) => {
      if (l.type !== 'stretch') return false;
      const sd = l.data as StretchData;
      return isValidPain(sd.painBefore) && isValidPain(sd.painAfter);
    })
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (rated.length === 0) return [];

  if (days <= 3) {
    return rated.map((l) => {
      const sd = l.data as StretchData;
      const emoji = getStretchEmoji(sd.stretchId, sd.stretchName);
      const before = sd.painBefore!;
      const after = sd.painAfter!;
      return {
        label: `${emoji} ${formatIntradayLabel(l.at, days)}`,
        painBefore: before,
        painAfter: after,
        delta: roundSigned1(after - before),
        count: 1,
      };
    });
  }

  const buckets = new Map<string, { label: string; beforeSum: number; afterSum: number; count: number }>();
  for (const l of rated) {
    const sd = l.data as StretchData;
    const dk = dayKey(l.at);
    const id = days <= 30 ? dk : weekStartKey(dk, weekStart);
    const label = id.slice(5);
    const cur = buckets.get(id) ?? { label, beforeSum: 0, afterSum: 0, count: 0 };
    cur.beforeSum += sd.painBefore!;
    cur.afterSum += sd.painAfter!;
    cur.count += 1;
    buckets.set(id, cur);
  }

  return [...buckets.values()].map((b) => {
    const before = Math.round((b.beforeSum / b.count) * 10) / 10;
    const after = Math.round((b.afterSum / b.count) * 10) / 10;
    return {
      label: b.label,
      painBefore: before,
      painAfter: after,
      delta: roundSigned1(b.afterSum / b.count - b.beforeSum / b.count),
      count: b.count,
    };
  });
}
