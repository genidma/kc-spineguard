import { brainFogToClarity } from './cognition';
import { MOOD_TAGS } from './logMeta';
import { dayKey } from './time';
import type { AnyLog, CognitionData, MoodData, PainData } from './types';

export interface MoodPoint {
  label: string;
  mood: number | null;
  tags: string[];
}

export interface MoodTagStat {
  tag: string;
  label: string;
  color: string;
  count: number;
  sharePct: number;
  uniqueDays: number;
  avgMood: number;
  avgPain: number | null;
  painDays: number;
  avgClarity: number | null;
  clarityDays: number;
}

export interface MoodTagSummary {
  totalMoodLogs: number;
  taggedMoodLogs: number;
  untaggedMoodLogs: number;
  tags: MoodTagStat[];
}

export function getMoodTagColor(tag: string): string {
  switch (tag) {
    case 'calm':
    case 'hopeful':
    case 'grateful':
      return '#059669'; // emerald
    case 'tired':
      return '#d97706'; // amber
    case 'anxious':
    case 'low':
    case 'irritable':
    case 'frustrated':
    case 'overwhelmed':
      return '#e11d48'; // rose
    default:
      return '#4f46e5'; // indigo
  }
}

export function getMoodTagLabel(tag: string): string {
  const match = MOOD_TAGS.find((t) => t.value === tag);
  if (match) return match.label;
  return tag ? tag[0].toUpperCase() + tag.slice(1) : tag;
}

export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const t = raw.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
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
  daily: Array<{ day?: string; label: string; mood: number | null }>,
  days: number,
): MoodPoint[] {
  if (days > 3) {
    const tagsByDay = new Map<string, Set<string>>();
    const sorted = windowLogs
      .filter((l) => l.type === 'mood')
      .slice()
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

    for (const l of sorted) {
      const k = dayKey(l.at);
      let set = tagsByDay.get(k);
      if (!set) {
        set = new Set();
        tagsByDay.set(k, set);
      }
      for (const t of normalizeTags((l.data as MoodData).tags)) {
        set.add(t);
      }
    }

    return daily.map((d) => ({
      label: d.label,
      mood: d.mood,
      tags: d.day ? [...(tagsByDay.get(d.day) ?? [])] : [],
    }));
  }

  const items = windowLogs
    .filter((l) => l.type === 'mood')
    .slice()
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (items.length === 0) return daily.map((d) => ({ label: d.label, mood: d.mood, tags: [] }));

  return items.map((l) => {
    const m = l.data as MoodData;
    return {
      label: formatIntradayLabel(l.at, days),
      mood: m.score,
      tags: normalizeTags(m.tags),
    };
  });
}

function buildDailyAverageMap(values: Map<string, { sum: number; count: number }>): Map<string, number> {
  const out = new Map<string, number>();
  for (const [day, { sum, count }] of values.entries()) {
    if (count > 0) out.set(day, sum / count);
  }
  return out;
}

export function buildMoodTagStats(windowLogs: AnyLog[]): MoodTagSummary {
  const painByDay = new Map<string, { sum: number; count: number }>();
  const clarityByDay = new Map<string, { sum: number; count: number }>();

  for (const l of windowLogs) {
    const k = dayKey(l.at);
    if (l.type === 'pain') {
      const intensity = (l.data as PainData).intensity;
      if (typeof intensity === 'number') {
        const cur = painByDay.get(k) ?? { sum: 0, count: 0 };
        cur.sum += intensity;
        cur.count += 1;
        painByDay.set(k, cur);
      }
    } else if (l.type === 'cognition') {
      const fog = (l.data as CognitionData).brainFog;
      if (typeof fog === 'number') {
        const cur = clarityByDay.get(k) ?? { sum: 0, count: 0 };
        cur.sum += brainFogToClarity(fog);
        cur.count += 1;
        clarityByDay.set(k, cur);
      }
    }
  }

  const dailyPainAvg = buildDailyAverageMap(painByDay);
  const dailyClarityAvg = buildDailyAverageMap(clarityByDay);

  let totalMoodLogs = 0;
  let taggedMoodLogs = 0;
  let untaggedMoodLogs = 0;
  const tagAgg = new Map<string, { count: number; moodSum: number; days: Set<string> }>();

  for (const l of windowLogs) {
    if (l.type !== 'mood') continue;
    const m = l.data as MoodData;
    totalMoodLogs += 1;
    const tags = normalizeTags(m.tags);
    if (tags.length === 0) {
      untaggedMoodLogs += 1;
      continue;
    }
    taggedMoodLogs += 1;
    const dk = dayKey(l.at);
    for (const tag of tags) {
      let cur = tagAgg.get(tag);
      if (!cur) {
        cur = { count: 0, moodSum: 0, days: new Set() };
        tagAgg.set(tag, cur);
      }
      cur.count += 1;
      cur.moodSum += m.score;
      cur.days.add(dk);
    }
  }

  const tags: MoodTagStat[] = [...tagAgg.entries()].map(([tag, agg]) => {
    let painSum = 0;
    let painDays = 0;
    let claritySum = 0;
    let clarityDays = 0;
    for (const dk of agg.days) {
      const p = dailyPainAvg.get(dk);
      if (p !== undefined) {
        painSum += p;
        painDays += 1;
      }
      const c = dailyClarityAvg.get(dk);
      if (c !== undefined) {
        claritySum += c;
        clarityDays += 1;
      }
    }

    const label = getMoodTagLabel(tag);
    return {
      tag,
      label,
      color: getMoodTagColor(tag),
      count: agg.count,
      sharePct: totalMoodLogs > 0 ? Math.round((agg.count / totalMoodLogs) * 100) : 0,
      uniqueDays: agg.days.size,
      avgMood: Math.round((agg.moodSum / agg.count) * 10) / 10,
      avgPain: round1(painSum, painDays),
      painDays,
      avgClarity: round1(claritySum, clarityDays),
      clarityDays,
    };
  });

  tags.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    totalMoodLogs,
    taggedMoodLogs,
    untaggedMoodLogs,
    tags,
  };
}
