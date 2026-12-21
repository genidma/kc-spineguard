import { describe, expect, it } from 'vitest';
import {
  buildMoodCascadeDots,
  buildMoodTagStats,
  buildMoodTimeline,
  getMoodTagColor,
  getMoodTagLabel,
  getMoodTagTone,
  normalizeTags,
} from './mood';
import { dayKey } from './time';
import type { AnyLog } from './types';

const moodLog = (id: string, at: string, score: number, tags: string[]): AnyLog => ({
  id,
  type: 'mood',
  at,
  data: { score, tags },
});

const painLog = (id: string, at: string, intensity: number): AnyLog => ({
  id,
  type: 'pain',
  at,
  data: { intensity, painType: 'chronic', locations: [], qualities: [] },
});

const cogLog = (id: string, at: string, brainFog: number): AnyLog => ({
  id,
  type: 'cognition',
  at,
  data: { focus: 3, brainFog, memory: 3 },
});

describe('mood tag helpers', () => {
  it('maps distinct semantic colors, tones, and labels including custom fallback tags', () => {
    expect(getMoodTagColor('grateful')).toBe('#059669');
    expect(getMoodTagColor('hopeful')).toBe('#16a34a');
    expect(getMoodTagColor('calm')).toBe('#0d9488');
    expect(getMoodTagColor('tired')).toBe('#d97706');
    expect(getMoodTagColor('low')).toBe('#64748b');
    expect(getMoodTagColor('anxious')).toBe('#f97316');
    expect(getMoodTagColor('irritable')).toBe('#ea580c');
    expect(getMoodTagColor('frustrated')).toBe('#e11d48');
    expect(getMoodTagColor('overwhelmed')).toBe('#b91c1c');
    expect(getMoodTagColor('customTag')).toBe('#6366f1');

    expect(getMoodTagTone('grateful')).toBe('uplifting');
    expect(getMoodTagTone('hopeful')).toBe('uplifting');
    expect(getMoodTagTone('calm')).toBe('uplifting');
    expect(getMoodTagTone('tired')).toBe('lowEnergy');
    expect(getMoodTagTone('low')).toBe('lowEnergy');
    expect(getMoodTagTone('anxious')).toBe('strained');
    expect(getMoodTagTone('irritable')).toBe('strained');
    expect(getMoodTagTone('frustrated')).toBe('strained');
    expect(getMoodTagTone('overwhelmed')).toBe('strained');
    expect(getMoodTagTone('customTag')).toBe('other');

    expect(getMoodTagLabel('calm')).toBe('Calm');
    expect(getMoodTagLabel('restless')).toBe('Restless');
    expect(getMoodTagLabel('')).toBe('');
  });

  it('normalizes, trims, and deduplicates tags while handling malformed values', () => {
    expect(normalizeTags(['calm', ' calm ', 'tired', '', '   ', 'calm'])).toEqual(['calm', 'tired']);
    expect(normalizeTags(undefined)).toEqual([]);
    expect(normalizeTags(null)).toEqual([]);
    expect(normalizeTags(['ok', 123 as unknown as string, null as unknown as string])).toEqual(['ok']);
  });

  it('sorts cascading mini-dots deterministically by tone and enforces maxDots overflow', () => {
    const res = buildMoodCascadeDots([
      'overwhelmed',
      'custom',
      'calm',
      'tired',
      'grateful',
      'calm',
      'anxious',
    ]);
    expect(res.dots.map((d) => ({ tag: d.tag, tone: d.tone, offsetIndex: d.offsetIndex }))).toEqual([
      { tag: 'grateful', tone: 'uplifting', offsetIndex: 0 },
      { tag: 'calm', tone: 'uplifting', offsetIndex: 1 },
      { tag: 'tired', tone: 'lowEnergy', offsetIndex: 2 },
      { tag: 'anxious', tone: 'strained', offsetIndex: 3 },
    ]);
    expect(res.overflowCount).toBe(2);

    expect(buildMoodCascadeDots(['calm', 'tired'], 0)).toEqual({ dots: [], overflowCount: 2 });
    expect(buildMoodCascadeDots([])).toEqual({ dots: [], overflowCount: 0 });
    expect(buildMoodCascadeDots(undefined as unknown as string[])).toEqual({ dots: [], overflowCount: 0 });
  });
});

describe('buildMoodTagStats', () => {
  it('handles empty and missing tag arrays cleanly', () => {
    const t = new Date(2026, 11, 20, 9, 0).toISOString();
    const logs: AnyLog[] = [
      moodLog('m1', t, 3, []),
      { id: 'm2', type: 'mood', at: t, data: { score: 4, tags: undefined as unknown as string[] } },
    ];
    expect(buildMoodTagStats(logs)).toEqual({
      totalMoodLogs: 2,
      taggedMoodLogs: 0,
      untaggedMoodLogs: 2,
      tags: [],
    });
  });

  it('counts tags, deduplicates within entries, sorts by count desc then label asc', () => {
    const d1 = new Date(2026, 11, 19, 10, 0).toISOString();
    const d2 = new Date(2026, 11, 20, 10, 0).toISOString();
    const logs: AnyLog[] = [
      moodLog('m1', d1, 4, ['calm', 'calm', 'grateful']),
      moodLog('m2', d2, 2, ['anxious']),
      moodLog('m3', d2, 5, ['calm']),
      moodLog('m4', d2, 3, []),
    ];

    const summary = buildMoodTagStats(logs);
    expect(summary.totalMoodLogs).toBe(4);
    expect(summary.taggedMoodLogs).toBe(3);
    expect(summary.untaggedMoodLogs).toBe(1);
    expect(summary.tags.map((t) => ({ tag: t.tag, count: t.count, sharePct: t.sharePct, avgMood: t.avgMood }))).toEqual([
      { tag: 'calm', count: 2, sharePct: 50, avgMood: 4.5 },
      { tag: 'anxious', count: 1, sharePct: 25, avgMood: 2 },
      { tag: 'grateful', count: 1, sharePct: 25, avgMood: 4 },
    ]);
  });

  it('averages pain and clarity per day before correlating across multi-entry days', () => {
    const d1a = new Date(2026, 11, 18, 9, 0).toISOString();
    const d1b = new Date(2026, 11, 18, 18, 0).toISOString();
    const d2 = new Date(2026, 11, 19, 10, 0).toISOString();
    const d3 = new Date(2026, 11, 20, 10, 0).toISOString();

    const logs: AnyLog[] = [
      // Day 1: two mood logs with 'tired', two pain logs (avg = 8), one cognition log (fog=4 -> clarity=2)
      moodLog('m1', d1a, 2, ['tired']),
      moodLog('m2', d1b, 3, ['tired']),
      painLog('p1', d1a, 6),
      painLog('p2', d1b, 10),
      cogLog('c1', d1a, 4),
      // Day 2: one mood log with 'tired', one pain log (4), no cognition
      moodLog('m3', d2, 4, ['tired']),
      painLog('p3', d2, 4),
      // Day 3: mood log with 'calm', no pain/cognition
      moodLog('m4', d3, 5, ['calm']),
    ];

    const summary = buildMoodTagStats(logs);
    const tired = summary.tags.find((t) => t.tag === 'tired')!;
    const calm = summary.tags.find((t) => t.tag === 'calm')!;

    expect(tired).toMatchObject({
      tone: 'lowEnergy',
      count: 3,
      uniqueDays: 2,
      avgMood: 3,
      // Mean of day 1 avg (8) and day 2 avg (4) = 6 (not weighted toward day 1's 2 pain logs)
      avgPain: 6,
      painDays: 2,
      avgClarity: 2,
      clarityDays: 1,
    });
    expect(calm).toMatchObject({
      tone: 'uplifting',
      count: 1,
      uniqueDays: 1,
      avgMood: 5,
      avgPain: null,
      painDays: 0,
      avgClarity: null,
      clarityDays: 0,
    });
  });
});

describe('buildMoodTimeline', () => {
  it('preserves intraday entries with per-entry tags on days <= 3', () => {
    const t1 = new Date(2026, 11, 20, 9, 0).toISOString();
    const t2 = new Date(2026, 11, 20, 14, 0).toISOString();
    const logs: AnyLog[] = [
      moodLog('m2', t2, 4, ['calm', 'calm']),
      moodLog('m1', t1, 2, ['anxious', 'tired']),
    ];

    const res = buildMoodTimeline(logs, [{ day: dayKey(t1), label: '12-20', mood: 3 }], 1);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ mood: 2, tags: ['anxious', 'tired'] });
    expect(res[1]).toMatchObject({ mood: 4, tags: ['calm'] });
  });

  it('aggregates unique same-day tags onto daily buckets on days > 3', () => {
    const t1 = new Date(2026, 11, 19, 9, 0).toISOString();
    const t2 = new Date(2026, 11, 19, 18, 0).toISOString();
    const dk1 = dayKey(t1);
    const logs: AnyLog[] = [
      moodLog('m1', t1, 3, ['tired', 'anxious']),
      moodLog('m2', t2, 4, ['calm', 'tired']),
    ];

    const res = buildMoodTimeline(
      logs,
      [
        { day: dk1, label: dk1.slice(5), mood: 3.5 },
        { day: '2026-12-20', label: '12-20', mood: null },
      ],
      7,
    );
    expect(res).toEqual([
      { label: dk1.slice(5), mood: 3.5, tags: ['tired', 'anxious', 'calm'] },
      { label: '12-20', mood: null, tags: [] },
    ]);
  });
});
