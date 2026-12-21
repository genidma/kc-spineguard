import { describe, expect, it } from 'vitest';
import {
  buildPainMgmtStats,
  buildPainMgmtTimeline,
  getPainMgmtColor,
  getPainMgmtLabel,
} from './painMgmt';
import { dayKey } from './time';
import type { AnyLog } from './types';

const pmLog = (
  id: string,
  at: string,
  method: string,
  durationMin?: number,
  effectiveness?: number,
): AnyLog => ({
  id,
  type: 'painMgmt',
  at,
  data: { method, durationMin, effectiveness },
});

describe('painMgmt helpers', () => {
  it('formats known and custom labels and maps semantic colors', () => {
    expect(getPainMgmtLabel('heat')).toBe('Heat');
    expect(getPainMgmtLabel('TENS')).toBe('TENS');
    expect(getPainMgmtLabel('foam roller')).toBe('Foam roller');
    expect(getPainMgmtLabel('dry needling')).toBe('Dry needling');
    expect(getPainMgmtLabel('')).toBe('Other');

    expect(getPainMgmtColor(null)).toBe('#db2777');
    expect(getPainMgmtColor(8)).toBe('#059669');
    expect(getPainMgmtColor(7)).toBe('#059669');
    expect(getPainMgmtColor(5)).toBe('#0284c7');
    expect(getPainMgmtColor(0)).toBe('#d97706');
  });

  it('handles empty windows cleanly', () => {
    expect(buildPainMgmtStats([])).toEqual({
      totalSessions: 0,
      totalMin: 0,
      avgMin: null,
      durationCount: 0,
      avgEffectiveness: null,
      effectivenessCount: 0,
      topMethod: null,
      mostEffective: null,
      methods: [],
    });
  });

  it('aggregates counts, durations, and effectiveness safely with missing and 0 values', () => {
    const t = new Date(2026, 11, 20, 10, 0).toISOString();
    const logs: AnyLog[] = [
      pmLog('1', t, 'heat', 20, 8),
      pmLog('2', t, 'heat', undefined, 6),
      pmLog('3', t, 'ice', 15, 0),
      pmLog('4', t, 'TENS', 30, undefined),
      pmLog('5', t, 'walking', undefined, undefined),
    ];

    const summary = buildPainMgmtStats(logs);
    expect(summary.totalSessions).toBe(5);
    expect(summary.totalMin).toBe(65);
    expect(summary.durationCount).toBe(3);
    expect(summary.avgMin).toBe(21.7);
    expect(summary.effectivenessCount).toBe(3);
    expect(summary.avgEffectiveness).toBe(4.7);
    expect(summary.topMethod?.method).toBe('heat');
    expect(summary.mostEffective?.method).toBe('heat');

    const ice = summary.methods.find((m) => m.method === 'ice')!;
    expect(ice.avgEffectiveness).toBe(0);
    expect(ice.effectivenessCount).toBe(1);
    expect(ice.color).toBe('#d97706');

    const tens = summary.methods.find((m) => m.method === 'TENS')!;
    expect(tens.avgEffectiveness).toBeNull();
    expect(tens.totalMin).toBe(30);
    expect(tens.color).toBe('#db2777');

    const walking = summary.methods.find((m) => m.method === 'walking')!;
    expect(walking.avgMin).toBeNull();
    expect(walking.avgEffectiveness).toBeNull();
  });

  it('breaks mostEffective ties by session count then label', () => {
    const t = new Date(2026, 11, 20, 10, 0).toISOString();
    const logs: AnyLog[] = [
      pmLog('1', t, 'bath', 20, 8),
      pmLog('2', t, 'massage', 20, 8),
      pmLog('3', t, 'massage', 25, 8),
    ];
    const summary = buildPainMgmtStats(logs);
    expect(summary.mostEffective?.method).toBe('massage');
    expect(summary.methods.map((m) => m.method)).toEqual(['massage', 'bath']);
  });
});

describe('buildPainMgmtTimeline', () => {
  it('aggregates daily buckets for days > 3 and preserves intraday points for days <= 3', () => {
    const t1 = new Date(2026, 11, 19, 9, 0).toISOString();
    const t2 = new Date(2026, 11, 19, 14, 0).toISOString();
    const t3 = new Date(2026, 11, 20, 11, 0).toISOString();
    const dk1 = dayKey(t1);
    const dk2 = dayKey(t3);

    const logs: AnyLog[] = [
      pmLog('1', t1, 'heat', 20, 6),
      pmLog('2', t2, 'ice', 10, 8),
      pmLog('3', t3, 'massage', 30, 0),
    ];

    const daily = buildPainMgmtTimeline(logs, [dk1, dk2], 7);
    expect(daily).toEqual([
      { label: dk1.slice(5), sessions: 2, totalMin: 30, avgEffectiveness: 7, methods: ['Heat', 'Ice'] },
      { label: dk2.slice(5), sessions: 1, totalMin: 30, avgEffectiveness: 0, methods: ['Massage'] },
    ]);

    const intraday = buildPainMgmtTimeline([logs[0], logs[1]], [dk1], 1);
    expect(intraday).toHaveLength(2);
    expect(intraday[0]).toMatchObject({ sessions: 1, totalMin: 20, avgEffectiveness: 6, methods: ['Heat'] });
    expect(intraday[1]).toMatchObject({ sessions: 1, totalMin: 10, avgEffectiveness: 8, methods: ['Ice'] });
  });
});
