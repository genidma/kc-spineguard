import { describe, expect, it } from 'vitest';
import {
  brainFogToClarity,
  buildCognitionTimeline,
  buildMoodTimeline,
  clarityToBrainFog,
  getAvailableMedOverlayKinds,
  summarizeCognitionWindow,
} from './cognition';
import { dayKey } from './time';
import type { AnyLog, Medication } from './types';

const gabapentin: Medication = {
  id: 'med-gaba',
  name: 'Gabapentin',
  kind: 'Gabapentinoid',
  unit: 'mg',
  active: true,
};

const ibuprofen: Medication = {
  id: 'med-ibu',
  name: 'Ibuprofen',
  kind: 'NSAID',
  unit: 'mg',
  active: true,
};

const vitaminB12: Medication = {
  id: 'med-b12',
  name: 'Vitamin B12',
  kind: 'Supplement',
  unit: 'mcg',
  isPainReliever: false,
  active: true,
};

const overriddenNsaid: Medication = {
  id: 'med-ovr',
  name: 'Custom Med',
  kind: 'NSAID',
  unit: 'mg',
  isPainReliever: false,
  active: true,
};

const cogLog = (id: string, at: string, focus: number, brainFog: number, memory: number): AnyLog => ({
  id,
  type: 'cognition',
  at,
  data: { focus, brainFog, memory },
});

const moodLog = (id: string, at: string, score: number): AnyLog => ({
  id,
  type: 'mood',
  at,
  data: { score, tags: [] },
});

const medLog = (
  id: string,
  at: string,
  medicationId: string,
  medicationName: string,
  kind: string,
  isPainReliever?: boolean,
): AnyLog => ({
  id,
  type: 'med',
  at,
  data: { medicationId, medicationName, kind, dose: 100, unit: 'mg', isPainReliever },
});

describe('clarity polarity helpers', () => {
  it('round-trips 1..5 between brainFog and clarity', () => {
    expect([1, 2, 3, 4, 5].map(brainFogToClarity)).toEqual([5, 4, 3, 2, 1]);
    expect([1, 2, 3, 4, 5].map(clarityToBrainFog)).toEqual([5, 4, 3, 2, 1]);
    for (const v of [1, 2, 3, 4, 5]) {
      expect(clarityToBrainFog(brainFogToClarity(v))).toBe(v);
    }
  });

  it('clamps out-of-range values to [1, 5]', () => {
    expect(brainFogToClarity(0)).toBe(5);
    expect(brainFogToClarity(9)).toBe(1);
    expect(clarityToBrainFog(-2)).toBe(5);
    expect(clarityToBrainFog(10)).toBe(1);
  });
});

describe('buildCognitionTimeline', () => {
  it('averages multiple same-day entries in daily mode (days = 7)', () => {
    const t1 = new Date(2026, 11, 18, 9, 0).toISOString();
    const t2 = new Date(2026, 11, 18, 21, 0).toISOString();
    const dk = dayKey(t1);
    const logs: AnyLog[] = [cogLog('c1', t1, 4, 2, 5), cogLog('c2', t2, 2, 4, 3)];

    const result = buildCognitionTimeline(logs, ['2026-12-17', dk], 7, [], 'off');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ focus: null, clarity: null, rawBrainFog: null, memory: null, medCount: null });
    expect(result[1]).toEqual({
      label: dk.slice(5),
      focus: 3,
      clarity: 3,
      rawBrainFog: 3,
      memory: 4,
      medCount: null,
      medNames: [],
    });
  });

  it('preserves separate chronological points in intraday mode (days = 1 and days = 3)', () => {
    const t1 = new Date(2026, 11, 20, 12, 0).toISOString();
    const t2 = new Date(2026, 11, 20, 12, 20).toISOString();
    const logs: AnyLog[] = [cogLog('c2', t2, 2, 5, 2), cogLog('c1', t1, 4, 1, 5)];

    const r1 = buildCognitionTimeline(logs, ['2026-12-20'], 1, [], 'off');
    expect(r1).toHaveLength(2);
    expect(r1[0]).toMatchObject({ focus: 4, clarity: 5, rawBrainFog: 1, memory: 5, medCount: null });
    expect(r1[1]).toMatchObject({ focus: 2, clarity: 1, rawBrainFog: 5, memory: 2, medCount: null });

    const r3 = buildCognitionTimeline(logs, ['2026-12-18', '2026-12-19', '2026-12-20'], 3, [], 'off');
    expect(r3).toHaveLength(2);
    expect(r3[0].label).toContain('12/20');
    expect(r3[1].label).toContain('12/20');
  });

  it('filters med overlays by pain reliever precedence and kind', () => {
    const tGaba = new Date(2026, 11, 20, 10, 0).toISOString();
    const tIbu = new Date(2026, 11, 20, 11, 0).toISOString();
    const tB12 = new Date(2026, 11, 20, 11, 30).toISOString();
    const tOvr = new Date(2026, 11, 20, 11, 45).toISOString();
    const tCog = new Date(2026, 11, 20, 12, 0).toISOString();
    const dk = dayKey(tCog);

    const meds = [gabapentin, ibuprofen, vitaminB12, overriddenNsaid];
    const logs: AnyLog[] = [
      medLog('m1', tGaba, gabapentin.id, gabapentin.name, gabapentin.kind),
      medLog('m2', tIbu, ibuprofen.id, ibuprofen.name, ibuprofen.kind),
      medLog('m3', tB12, vitaminB12.id, vitaminB12.name, vitaminB12.kind, true), // library says false
      medLog('m4', tOvr, overriddenNsaid.id, overriddenNsaid.name, overriddenNsaid.kind, true), // library says false
      cogLog('c1', tCog, 3, 4, 3),
    ];

    const painDaily = buildCognitionTimeline(logs, [dk], 7, meds, 'pain');
    expect(painDaily[0].medCount).toBe(2);
    expect(painDaily[0].medNames).toEqual(['Gabapentin', 'Ibuprofen']);

    const gabaDaily = buildCognitionTimeline(logs, [dk], 7, meds, 'kind:Gabapentinoid');
    expect(gabaDaily[0].medCount).toBe(1);
    expect(gabaDaily[0].medNames).toEqual(['Gabapentin']);

    const offDaily = buildCognitionTimeline(logs, [dk], 7, meds, 'off');
    expect(offDaily[0].medCount).toBeNull();
    expect(offDaily[0].medNames).toEqual([]);
  });

  it('merges same-minute med and cognition logs in intraday mode and preserves distinct timestamps', () => {
    const tSame1 = new Date(2026, 11, 20, 10, 0, 10).toISOString();
    const tSame2 = new Date(2026, 11, 20, 10, 0, 45).toISOString();
    const tLater = new Date(2026, 11, 20, 14, 15, 0).toISOString();
    const logs: AnyLog[] = [
      cogLog('c1', tSame1, 3, 3, 4),
      medLog('m1', tSame2, gabapentin.id, gabapentin.name, gabapentin.kind),
      medLog('m2', tLater, gabapentin.id, gabapentin.name, gabapentin.kind),
    ];

    const result = buildCognitionTimeline(logs, ['2026-12-20'], 1, [gabapentin], 'kind:Gabapentinoid');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ focus: 3, clarity: 3, memory: 4, medCount: 1, medNames: ['Gabapentin'] });
    expect(result[1]).toMatchObject({ focus: null, clarity: null, memory: null, medCount: 1, medNames: ['Gabapentin'] });
  });
});

describe('getAvailableMedOverlayKinds', () => {
  it('lists Gabapentinoid first and ignores non-pain medications', () => {
    const t = new Date(2026, 11, 20, 10, 0).toISOString();
    const logs: AnyLog[] = [
      medLog('m1', t, ibuprofen.id, ibuprofen.name, ibuprofen.kind),
      medLog('m2', t, vitaminB12.id, vitaminB12.name, vitaminB12.kind, true),
      medLog('m3', t, gabapentin.id, gabapentin.name, gabapentin.kind),
      medLog('m4', t, 'med-apap', 'Acetaminophen', 'Acetaminophen'),
    ];
    expect(getAvailableMedOverlayKinds(logs, [ibuprofen, vitaminB12, gabapentin])).toEqual([
      'Gabapentinoid',
      'Acetaminophen',
      'NSAID',
    ]);
  });
});

describe('buildMoodTimeline', () => {
  it('keeps intraday points on days <= 3 and daily buckets on days > 3', () => {
    const t1 = new Date(2026, 11, 20, 9, 0).toISOString();
    const t2 = new Date(2026, 11, 20, 15, 30).toISOString();
    const logs: AnyLog[] = [moodLog('m2', t2, 4), moodLog('m1', t1, 2)];
    const daily = [{ label: '12-20', mood: 3 }];

    const intraday = buildMoodTimeline(logs, daily, 1);
    expect(intraday).toHaveLength(2);
    expect(intraday.map((p) => p.mood)).toEqual([2, 4]);

    const macro = buildMoodTimeline(logs, daily, 7);
    expect(macro).toEqual([{ label: '12-20', mood: 3, tags: [] }]);
  });
});

describe('summarizeCognitionWindow', () => {
  it('returns null averages for empty logs and 1-decimal averages otherwise', () => {
    expect(summarizeCognitionWindow([])).toEqual({
      count: 0,
      avgFocus: null,
      avgClarity: null,
      avgBrainFog: null,
      avgMemory: null,
    });

    const t = new Date(2026, 11, 20, 9, 0).toISOString();
    const logs: AnyLog[] = [
      cogLog('c1', t, 5, 1, 4),
      cogLog('c2', t, 3, 2, 5),
      cogLog('c3', t, 3, 2, 4),
    ];
    expect(summarizeCognitionWindow(logs)).toEqual({
      count: 3,
      avgFocus: 3.7,
      avgClarity: 4.3,
      avgBrainFog: 1.7,
      avgMemory: 4.3,
    });
  });
});
