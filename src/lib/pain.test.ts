import { describe, expect, it } from 'vitest';
import {
  buildPainBreakdowns,
  buildPainLocationTimeline,
  buildPainTimeline,
  buildWindowDayKeys,
  filterLogsInWindow,
  formatLocationLabel,
} from './pain';
import { dayKey } from './time';
import type { AnyLog, Medication, PainType } from './types';

const painLog = (
  id: string,
  at: string,
  intensity: number,
  opts: {
    painType?: PainType;
    locations?: string[];
    qualities?: string[];
    triggers?: string[];
  } = {},
): AnyLog => ({
  id,
  type: 'pain',
  at,
  data: {
    intensity,
    painType: opts.painType ?? 'chronic',
    locations: opts.locations ?? [],
    qualities: opts.qualities ?? [],
    triggers: opts.triggers,
  },
});

const ibu: Medication = {
  id: 'm1',
  name: 'Ibuprofen',
  kind: 'NSAID',
  unit: 'mg',
  active: true,
};

const b12: Medication = {
  id: 'm2',
  name: 'Vitamin B12',
  kind: 'Supplement',
  unit: 'mcg',
  isPainReliever: false,
  active: true,
};

const medLog = (id: string, at: string, med: Medication): AnyLog => ({
  id,
  type: 'med',
  at,
  data: { medicationId: med.id, medicationName: med.name, kind: med.kind, dose: 200, unit: med.unit },
});

describe('window boundary helpers', () => {
  it('builds exact N local day keys ending at now and excludes older entries', () => {
    const now = new Date(2026, 11, 20, 15, 0);
    const keys1 = buildWindowDayKeys(1, now);
    expect(keys1).toEqual(['2026-12-20']);

    const keys3 = buildWindowDayKeys(3, now);
    expect(keys3).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);

    const logs: AnyLog[] = [
      painLog('too-old', new Date(2026, 11, 17, 23, 59).toISOString(), 9),
      painLog('day-1', new Date(2026, 11, 18, 0, 1).toISOString(), 5),
      painLog('today', new Date(2026, 11, 20, 10, 0).toISOString(), 7),
    ];

    expect(filterLogsInWindow(logs, keys3).map((l) => l.id)).toEqual(['day-1', 'today']);
    expect(filterLogsInWindow(logs, keys1).map((l) => l.id)).toEqual(['today']);
  });
});

describe('buildPainTimeline', () => {
  it('merges same-minute intraday pain + pain-reliever med logs and excludes non-pain meds', () => {
    const t1 = new Date(2026, 11, 20, 9, 0, 5).toISOString();
    const t1Med = new Date(2026, 11, 20, 9, 0, 40).toISOString();
    const tB12 = new Date(2026, 11, 20, 9, 30, 0).toISOString();
    const t2 = new Date(2026, 11, 20, 14, 0, 0).toISOString();

    const logs: AnyLog[] = [
      painLog('p1', t1, 6, { painType: 'flare', locations: ['lowerBack:left'], qualities: ['shooting'], triggers: ['sitting'] }),
      medLog('med1', t1Med, ibu),
      medLog('med2', tB12, b12),
      painLog('p2', t2, 4, { painType: 'chronic', locations: ['thigh:left'] }),
    ];

    const intra = buildPainTimeline(logs, ['2026-12-20'], 1, [ibu, b12]);
    expect(intra).toHaveLength(2);
    expect(intra[0]).toMatchObject({
      avgPain: 6,
      maxPain: 6,
      medCount: 1,
      painCount: 1,
      painTypes: ['flare'],
      locations: ['Lower back (L)'],
      qualities: ['Shooting'],
      triggers: ['Sitting'],
      medNames: ['Ibuprofen'],
    });
    expect(intra[1]).toMatchObject({ avgPain: 4, maxPain: 4, medCount: 0, painCount: 1 });
  });

  it('buckets daily for days > 3', () => {
    const t1 = new Date(2026, 11, 19, 8, 0).toISOString();
    const t2 = new Date(2026, 11, 19, 20, 0).toISOString();
    const dk1 = dayKey(t1);
    const dk2 = '2026-12-20';

    const logs: AnyLog[] = [
      painLog('p1', t1, 4, { painType: 'chronic' }),
      painLog('p2', t2, 8, { painType: 'flare' }),
      medLog('med1', t2, ibu),
    ];

    const daily = buildPainTimeline(logs, [dk1, dk2], 7, [ibu]);
    expect(daily).toHaveLength(2);
    expect(daily[0]).toMatchObject({ label: dk1.slice(5), avgPain: 6, maxPain: 8, medCount: 1, painCount: 2 });
    expect(daily[1]).toMatchObject({ label: '12-20', avgPain: null, maxPain: null, medCount: 0, painCount: 0 });
  });
});

describe('buildPainBreakdowns', () => {
  it('aggregates types, locations, qualities, and triggers including undefined/empty triggers', () => {
    const t = new Date(2026, 11, 20, 10, 0).toISOString();
    const logs: AnyLog[] = [
      painLog('p1', t, 7, {
        painType: 'flare',
        locations: ['lowerBack:left', 'buttock:left', 'lowerBack:left'],
        qualities: ['shooting', 'numbness'],
        triggers: ['sitting', 'bending'],
      }),
      painLog('p2', t, 5, {
        painType: 'chronic',
        locations: ['lowerBack:left'],
        qualities: ['aching'],
        triggers: undefined,
      }),
      painLog('p3', t, 3, {
        painType: 'chronic',
        locations: [],
        qualities: [],
        triggers: [],
      }),
    ];

    const b = buildPainBreakdowns(logs);
    expect(b.totalPainLogs).toBe(3);
    expect(b.taggedLocationsCount).toBe(2);
    expect(b.taggedQualitiesCount).toBe(2);
    expect(b.taggedTriggersCount).toBe(1);
    expect(b.byType.map((x) => ({ type: x.type, count: x.count, avgIntensity: x.avgIntensity }))).toEqual([
      { type: 'chronic', count: 2, avgIntensity: 4 },
      { type: 'flare', count: 1, avgIntensity: 7 },
    ]);
    expect(b.byLocation[0]).toMatchObject({ key: 'lowerBack:left', label: 'Lower back (L)', count: 2, avgIntensity: 6, maxIntensity: 7 });
    expect(b.locationMap['buttock:left']).toMatchObject({ label: 'Buttock (L)', count: 1, avgIntensity: 7 });
    expect(b.byQuality.map((q) => q.value)).toEqual(['numbness', 'shooting', 'aching']);
    expect(b.byTrigger.map((x) => x.value)).toEqual(['bending', 'sitting']);
    expect(formatLocationLabel('foot:right')).toBe('Foot / toes (R)');
  });
});

describe('buildPainLocationTimeline', () => {
  it('orders activeLocations anatomically and groups daily vs weekly slices', () => {
    const mon = new Date(2026, 11, 14, 10, 0).toISOString(); // Monday
    const sun = new Date(2026, 11, 20, 10, 0).toISOString(); // Sunday same week (Mon start) / next week (Sun start)

    const logs: AnyLog[] = [
      painLog('p1', mon, 6, { locations: ['calf:left', 'lowerBack:left'] }),
      painLog('p2', sun, 8, { locations: ['foot:right', 'lowerBack:left'] }),
    ];

    const daily = buildPainLocationTimeline(logs, 7, 'monday');
    expect(daily.mode).toBe('daily');
    expect(daily.slices).toHaveLength(2);
    expect(daily.activeLocations.map((l) => l.key)).toEqual(['lowerBack:left', 'calf:left', 'foot:right']);

    const weeklyMon = buildPainLocationTimeline(logs, 90, 'monday');
    expect(weeklyMon.mode).toBe('weekly');
    expect(weeklyMon.slices).toHaveLength(1);
    expect(weeklyMon.slices[0].byLocation['lowerBack:left']).toEqual({ count: 2, avgIntensity: 7, maxIntensity: 8 });

    const weeklySun = buildPainLocationTimeline(logs, 90, 'sunday');
    expect(weeklySun.slices).toHaveLength(2);
  });
});
