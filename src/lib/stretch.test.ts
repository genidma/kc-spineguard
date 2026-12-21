import { describe, expect, it } from 'vitest';
import {
  buildStretchDeltaTimeline,
  buildStretchStats,
  formatDeltaLabel,
  getStretchEmoji,
} from './stretch';
import type { AnyLog } from './types';

const stretchLog = (
  id: string,
  at: string,
  name: string,
  opts: { durationSec?: number; sets?: number; reps?: number; painBefore?: number; painAfter?: number; stretchId?: string } = {},
): AnyLog => ({
  id,
  type: 'stretch',
  at,
  data: {
    stretchId: opts.stretchId ?? 's1',
    stretchName: name,
    durationSec: opts.durationSec,
    sets: opts.sets,
    reps: opts.reps,
    painBefore: opts.painBefore,
    painAfter: opts.painAfter,
  },
});

describe('stretch helpers', () => {
  it('maps clinical stretch emojis and formats delta labels', () => {
    expect(getStretchEmoji('malasana', 'Deep Squat')).toBe('🧘');
    expect(getStretchEmoji('piriformis', 'Supine Piriformis')).toBe('🎯');
    expect(getStretchEmoji('other', 'Mystery Stretch')).toBe('🤸');

    expect(formatDeltaLabel(-3)).toBe('-3');
    expect(formatDeltaLabel(0)).toBe('0');
    expect(formatDeltaLabel(1.5)).toBe('+1.5');
  });

  it('tracks complete, partial, and missing pain deltas and handles 0 properly', () => {
    const t = new Date(2026, 11, 20, 9, 0).toISOString();
    const logs: AnyLog[] = [
      stretchLog('1', t, 'Deep Squat', { durationSec: 180, sets: 2, reps: 3, painBefore: 4, painAfter: 0 }), // -4
      stretchLog('2', t, 'Deep Squat', { durationSec: 120, sets: 1, reps: 2, painBefore: 6, painAfter: 3 }), // -3
      stretchLog('3', t, 'Cat-Cow', { durationSec: 60, sets: 1, reps: 5, painBefore: 3, painAfter: 3 }), // 0
      stretchLog('4', t, 'Cat-Cow', { durationSec: 60, sets: 1, reps: 5, painBefore: 2, painAfter: 4 }), // +2
      stretchLog('5', t, 'Piriformis', { durationSec: 90, painBefore: 5 }), // partial
      stretchLog('6', t, 'Piriformis', { durationSec: 90, painAfter: 2 }), // partial
      stretchLog('7', t, 'Piriformis', { durationSec: 60 }), // missing
    ];

    const { summary, byType } = buildStretchStats(logs);
    expect(summary).toEqual({
      totalSessions: 7,
      totalMin: 11,
      totalSets: 5,
      totalReps: 15,
      completeDeltaCount: 4,
      partialCount: 2,
      missingCount: 1,
      avgPainBefore: 3.8,
      avgPainAfter: 2.5,
      avgDelta: -1.3,
      improvedCount: 2,
      unchangedCount: 1,
      worsenedCount: 1,
    });

    expect(byType.map((tItem) => tItem.name)).toEqual(['Deep Squat', 'Piriformis', 'Cat-Cow']);
    expect(byType[0]).toMatchObject({
      sessions: 2,
      totalMin: 5,
      avgDurationMin: 2.5,
      totalSets: 3,
      totalReps: 5,
      completeDeltaCount: 2,
      avgPainBefore: 5,
      avgPainAfter: 1.5,
      avgDelta: -3.5,
    });
    expect(byType[1]).toMatchObject({
      sessions: 3,
      totalMin: 4,
      completeDeltaCount: 0,
      avgDelta: null,
    });
  });

  it('builds intraday (<=3d), daily (7-30d), and weekly (>30d) delta timelines', () => {
    const mon = new Date(2026, 11, 14, 9, 0).toISOString();
    const monPm = new Date(2026, 11, 14, 18, 0).toISOString();
    const sun = new Date(2026, 11, 20, 10, 0).toISOString();

    const logs: AnyLog[] = [
      stretchLog('1', mon, 'Malasana', { painBefore: 6, painAfter: 4 }),
      stretchLog('2', monPm, 'Cat-Cow', { painBefore: 4, painAfter: 2 }),
      stretchLog('3', sun, 'Piriformis', { painBefore: 5, painAfter: 3 }),
      stretchLog('4', sun, 'Piriformis', { painBefore: 5 }), // partial, excluded
    ];

    const intra = buildStretchDeltaTimeline([logs[0], logs[1]], 1, 'monday');
    expect(intra).toHaveLength(2);
    expect(intra[0]).toMatchObject({ painBefore: 6, painAfter: 4, delta: -2, count: 1 });
    expect(intra[1]).toMatchObject({ painBefore: 4, painAfter: 2, delta: -2, count: 1 });

    const daily = buildStretchDeltaTimeline(logs, 7, 'monday');
    expect(daily).toHaveLength(2);
    expect(daily[0]).toMatchObject({ label: '12-14', painBefore: 5, painAfter: 3, delta: -2, count: 2 });
    expect(daily[1]).toMatchObject({ label: '12-20', painBefore: 5, painAfter: 3, delta: -2, count: 1 });

    const weeklyMon = buildStretchDeltaTimeline(logs, 90, 'monday');
    expect(weeklyMon).toHaveLength(1);
    expect(weeklyMon[0]).toMatchObject({ painBefore: 5, painAfter: 3, delta: -2, count: 3 });

    const weeklySun = buildStretchDeltaTimeline(logs, 90, 'sunday');
    expect(weeklySun).toHaveLength(2);
  });
});
