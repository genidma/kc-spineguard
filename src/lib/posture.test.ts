import { describe, expect, it } from 'vitest';
import {
  buildPostureStats,
  buildPostureTimeline,
  getPostureAidLabel,
  getPosturePositionColor,
  getPosturePositionLabel,
  getPostureQualityColor,
  type PostureQuality,
} from './posture';
import { dayKey } from './time';
import type { AnyLog, PostureData, PostureKind } from './types';

const postureLog = (
  id: string,
  at: string,
  data: Partial<PostureData> & { position?: PostureKind; quality?: PostureQuality } = {},
): AnyLog => ({
  id,
  type: 'posture',
  at,
  data: { position: 'sitting', quality: 'fair', ...data },
});

const localIso = (y: number, m: number, d: number, h: number, min: number) =>
  new Date(y, m - 1, d, h, min).toISOString();

describe('posture helpers', () => {
  it('formats known and custom labels and maps semantic colors', () => {
    expect(getPosturePositionLabel('sitting')).toBe('Sitting');
    expect(getPosturePositionLabel('lifting')).toBe('Lifting');
    expect(getPosturePositionLabel('custom')).toBe('Custom');
    expect(getPosturePositionLabel('')).toBe('Other');

    expect(getPosturePositionColor('sitting')).toBe('#0891b2');
    expect(getPosturePositionColor('standing')).toBe('#0284c7');
    expect(getPosturePositionColor('custom')).toBe('#64748b');

    expect(getPostureAidLabel('lumbar roll')).toBe('Lumbar roll');
    expect(getPostureAidLabel('standing desk')).toBe('Standing desk');
    expect(getPostureAidLabel('custom aid')).toBe('Custom aid');

    expect(getPostureQualityColor('good')).toBe('#059669');
    expect(getPostureQualityColor('fair')).toBe('#d97706');
    expect(getPostureQualityColor('poor')).toBe('#dc2626');
    expect(getPostureQualityColor('unknown')).toBe('#64748b');
  });

  it('handles empty windows cleanly with stable daily buckets', () => {
    const dayKeys = [dayKey(new Date(2026, 11, 19, 12)), dayKey(new Date(2026, 11, 20, 12))];
    const summary = buildPostureStats([]);
    expect(summary.totalChecks).toBe(0);
    expect(summary.totalMin).toBe(0);
    expect(summary.avgMin).toBeNull();
    expect(summary.goodPct).toBe(0);
    expect(summary.avgPainDuring).toBeNull();
    expect(summary.topPosition).toBeNull();
    expect(summary.topAid).toBeNull();
    expect(summary.positions).toEqual([]);
    expect(summary.aids).toEqual([]);
    expect(summary.qualities.map((q) => [q.quality, q.count, q.sharePct])).toEqual([
      ['good', 0, 0],
      ['fair', 0, 0],
      ['poor', 0, 0],
    ]);

    expect(buildPostureTimeline([], dayKeys, 7)).toEqual([
      expect.objectContaining({ label: '12-19', checks: 0, goodPct: null, avgPainDuring: null, positions: [], aids: [] }),
      expect.objectContaining({ label: '12-20', checks: 0, goodPct: null, avgPainDuring: null, positions: [], aids: [] }),
    ]);
    expect(buildPostureTimeline([], dayKeys, 1)).toHaveLength(2);
  });

  it('aggregates positions, quality, duration, aids and painDuring with optional/0 values', () => {
    const t = localIso(2026, 12, 20, 10, 0);
    const logs: AnyLog[] = [
      postureLog('1', t, {
        position: 'sitting',
        quality: 'good',
        durationMin: 30,
        aids: ['lumbar roll', 'standing desk', 'lumbar roll'],
        painDuring: 2,
      }),
      postureLog('2', t, {
        position: 'sitting',
        quality: 'poor',
        durationMin: 0,
        aids: ['lumbar roll'],
        painDuring: 0,
      }),
      postureLog('3', t, {
        position: 'standing',
        quality: 'good',
        durationMin: undefined,
        aids: undefined,
        painDuring: undefined,
      }),
      postureLog('4', t, {
        position: 'walking',
        quality: 'fair',
        durationMin: 15,
        aids: ['footrest'],
        painDuring: 4,
      }),
      {
        id: '5',
        type: 'pain',
        at: t,
        data: { intensity: 3, painType: 'acute', locations: [], qualities: [] },
      },
    ];

    const summary = buildPostureStats(logs);

    expect(summary.totalChecks).toBe(4);
    expect(summary.goodCount).toBe(2);
    expect(summary.fairCount).toBe(1);
    expect(summary.poorCount).toBe(1);
    expect(summary.goodPct).toBe(50);
    expect(summary.durationCount).toBe(3); // 0 is a real value; undefined is not
    expect(summary.totalMin).toBe(45);
    expect(summary.avgMin).toBe(15);
    expect(summary.painCount).toBe(3); // 0 is a real value; undefined is not
    expect(summary.avgPainDuring).toBe(2);

    expect(summary.positions.map((p) => p.position)).toEqual(['sitting', 'walking', 'standing']);
    const sitting = summary.positions.find((p) => p.position === 'sitting')!;
    expect(sitting.count).toBe(2);
    expect(sitting.sharePct).toBe(50);
    expect(sitting.durationCount).toBe(2);
    expect(sitting.totalMin).toBe(30);
    expect(sitting.avgMin).toBe(15);
    expect(sitting.goodPct).toBe(50);
    expect(sitting.painCount).toBe(2);
    expect(sitting.avgPainDuring).toBe(1);
    expect(sitting.aids).toEqual([
      { aid: 'lumbar roll', label: 'Lumbar roll', count: 2, sharePct: 100 },
      { aid: 'standing desk', label: 'Standing desk', count: 1, sharePct: 50 },
    ]);

    const standing = summary.positions.find((p) => p.position === 'standing')!;
    expect(standing.avgMin).toBeNull();
    expect(standing.avgPainDuring).toBeNull();
    expect(standing.aids).toEqual([]);

    expect(summary.aids).toEqual([
      { aid: 'lumbar roll', label: 'Lumbar roll', count: 2, sharePct: 50 },
      { aid: 'footrest', label: 'Footrest', count: 1, sharePct: 25 },
      { aid: 'standing desk', label: 'Standing desk', count: 1, sharePct: 25 },
    ]);
    expect(summary.topPosition?.position).toBe('sitting');
    expect(summary.topAid?.aid).toBe('lumbar roll');
  });

  it('builds daily timelines with empty days and optional data', () => {
    const dayKeys = ['2026-12-18', '2026-12-19', '2026-12-20'];
    const logs: AnyLog[] = [
      postureLog('1', localIso(2026, 12, 18, 9, 15), {
        position: 'standing',
        quality: 'good',
        durationMin: 20,
        painDuring: 1,
        aids: ['standing desk'],
      }),
      postureLog('2', localIso(2026, 12, 18, 15, 45), {
        position: 'sitting',
        quality: 'poor',
        durationMin: 10,
        painDuring: 5,
      }),
      postureLog('3', localIso(2026, 12, 20, 8, 0), {
        position: 'sitting',
        quality: 'good',
      }),
    ];

    const points = buildPostureTimeline(logs, dayKeys, 7);
    expect(points).toHaveLength(3);
    expect(points[0]).toEqual({
      label: '12-18',
      checks: 2,
      totalMin: 30,
      avgMin: 15,
      durationCount: 2,
      goodPct: 50,
      avgPainDuring: 3,
      painCount: 2,
      positions: ['Sitting', 'Standing'],
      aids: ['Standing desk'],
    });
    expect(points[1]).toEqual({
      label: '12-19',
      checks: 0,
      totalMin: 0,
      avgMin: null,
      durationCount: 0,
      goodPct: null,
      avgPainDuring: null,
      painCount: 0,
      positions: [],
      aids: [],
    });
    expect(points[2].checks).toBe(1);
    expect(points[2].goodPct).toBe(100);
    expect(points[2].totalMin).toBe(0);
    expect(points[2].avgMin).toBeNull();
  });

  it('builds intraday timelines for 1d and 3d ranges', () => {
    const dayKeys = ['2026-12-19', '2026-12-20'];
    const logs: AnyLog[] = [
      postureLog('1', localIso(2026, 12, 20, 9, 5), { position: 'sitting', quality: 'good' }),
      postureLog('2', localIso(2026, 12, 20, 9, 5), { position: 'standing', quality: 'poor', painDuring: 3 }),
      postureLog('3', localIso(2026, 12, 20, 14, 30), { position: 'walking', quality: 'fair', durationMin: 12 }),
    ];

    const oneDay = buildPostureTimeline(logs, dayKeys, 1);
    expect(oneDay).toHaveLength(2);
    expect(oneDay[0].checks).toBe(2);
    expect(oneDay[0].positions).toEqual(['Sitting', 'Standing']);
    expect(oneDay[0].goodPct).toBe(50);
    expect(oneDay[0].avgPainDuring).toBe(3);
    expect(oneDay[1].checks).toBe(1);
    expect(oneDay[1].positions).toEqual(['Walking']);
    expect(oneDay[1].totalMin).toBe(12);

    const threeDay = buildPostureTimeline(logs, dayKeys, 3);
    expect(threeDay).toHaveLength(2);
    expect(threeDay[0].label).toContain('12/20');
    expect(threeDay[0].checks).toBe(2);
  });
});
