import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  BarChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
  Legend,
  Cell,
} from 'recharts';
import { TrendingUp, TriangleAlert } from 'lucide-react';
import { useAppData } from '../hooks/useAppData';
import { dayKey, fmtDate, fmtTime } from '../lib/time';
import { MOOD_FACES, summarize } from '../lib/logMeta';
import type { FallData, MedData, MoodData, PainData, StretchData, WeightData } from '../lib/types';
import {
  buildCognitionTimeline,
  getAvailableMedOverlayKinds,
  isPainRelieverMed,
  summarizeCognitionWindow,
  type CognitionPoint,
  type MedOverlayFilter,
} from '../lib/cognition';
import {
  MOOD_TAG_LEGEND,
  buildMoodCascadeDots,
  buildMoodTagStats,
  buildMoodTimeline,
  getMoodTagColor,
  getMoodTagLabel,
  type MoodPoint,
  type MoodTagStat,
} from '../lib/mood';
import {
  buildPainMgmtStats,
  buildPainMgmtTimeline,
  type PainMgmtMethodStat,
  type PainMgmtTimelinePoint,
} from '../lib/painMgmt';
import {
  buildPainBreakdowns,
  buildPainLocationTimeline,
  buildPainTimeline,
  buildWindowDayKeys,
  filterLogsInWindow,
  type PainTimelinePoint,
} from '../lib/pain';
import {
  buildPostureStats,
  buildPostureTimeline,
  type PosturePositionStat,
  type PostureTimelinePoint,
} from '../lib/posture';
import {
  buildStretchDeltaTimeline,
  buildStretchStats,
  formatDeltaLabel,
  getStretchEmoji,
} from '../lib/stretch';
import { PainBodyHeatmap } from './PainBodyHeatmap';
import { Chips, Empty, PageHeader, SectionTitle, card, painColor } from './ui';

type Range = 1 | 2 | 3 | 7 | 30 | 45 | 90 | 180;

function PainTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PainTimelinePoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1 max-w-[240px]">
      <div className="font-black text-[#171c22] dark:text-white">{label}</div>
      {p.painCount > 0 && (
        <>
          <div className="flex items-center justify-between gap-4 font-bold text-red-600">
            <span>{p.painCount === 1 ? 'Pain' : 'Peak pain'}</span>
            <span className="tabular-nums">{p.maxPain}/10</span>
          </div>
          {p.painCount > 1 && p.avgPain !== null && (
            <div className="flex items-center justify-between gap-4 font-bold text-[#0051ae]">
              <span>Avg pain ({p.painCount}×)</span>
              <span className="tabular-nums">{p.avgPain}/10</span>
            </div>
          )}
          {p.painTypes.length > 0 && (
            <div className="text-[11px] text-[#424753] dark:text-gray-300 capitalize">
              <span className="font-bold">Type:</span> {p.painTypes.join(', ')}
            </div>
          )}
          {p.locations.length > 0 && (
            <div className="text-[11px] text-[#424753] dark:text-gray-300">
              <span className="font-bold">Where:</span> {p.locations.join(', ')}
            </div>
          )}
          {p.qualities.length > 0 && (
            <div className="text-[11px] text-[#424753] dark:text-gray-300">
              <span className="font-bold">Feels:</span> {p.qualities.join(', ')}
            </div>
          )}
          {p.triggers.length > 0 && (
            <div className="text-[11px] text-[#424753] dark:text-gray-300">
              <span className="font-bold">Triggers:</span> {p.triggers.join(', ')}
            </div>
          )}
        </>
      )}
      {p.medCount > 0 && (
        <div className="pt-1 mt-1 border-t border-[#e4e8f0] dark:border-gray-700">
          <div className="flex items-center justify-between gap-4 text-violet-600 dark:text-violet-400 font-bold">
            <span>Med doses</span>
            <span className="tabular-nums">{p.medCount}</span>
          </div>
          {p.medNames.length > 0 && <div className="text-[11px] text-[#88909f]">{p.medNames.join(', ')}</div>}
        </div>
      )}
    </div>
  );
}

function PainMgmtMethodTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PainMgmtMethodStat }>;
}) {
  if (!active || !payload?.length) return null;
  const m = payload[0]?.payload;
  if (!m) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{m.label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Sessions</span>
        <span className="tabular-nums font-bold">
          {m.count}× ({m.sharePct}%)
        </span>
      </div>
      {m.durationCount > 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Duration</span>
          <span className="tabular-nums font-bold">
            {m.totalMin}m (avg {m.avgMin}m)
          </span>
        </div>
      )}
      {m.avgEffectiveness !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Avg relief</span>
          <span className="tabular-nums font-bold">{m.avgEffectiveness}/10</span>
        </div>
      )}
    </div>
  );
}

function PainMgmtTimelineTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PainMgmtTimelinePoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Sessions</span>
        <span className="tabular-nums font-bold">
          {p.sessions} ({p.totalMin}m)
        </span>
      </div>
      {p.avgEffectiveness !== null && (
        <div className="flex items-center justify-between gap-4 text-pink-600 dark:text-pink-400 font-bold">
          <span>Avg relief</span>
          <span className="tabular-nums">{p.avgEffectiveness}/10</span>
        </div>
      )}
      {p.methods.length > 0 && (
        <div className="text-[11px] text-[#88909f] max-w-[200px]">{p.methods.join(', ')}</div>
      )}
    </div>
  );
}

function PosturePositionTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PosturePositionStat }>;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{p.label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Checks</span>
        <span className="tabular-nums font-bold">
          {p.count}× ({p.sharePct}%)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Good posture</span>
        <span className="tabular-nums font-bold">{p.goodPct}%</span>
      </div>
      {p.durationCount > 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Duration</span>
          <span className="tabular-nums font-bold">
            {p.totalMin}m (avg {p.avgMin}m)
          </span>
        </div>
      )}
      {p.avgPainDuring !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Avg pain during</span>
          <span className="tabular-nums font-bold">{p.avgPainDuring}/10</span>
        </div>
      )}
      {p.aids.length > 0 && (
        <div className="text-[11px] text-[#88909f] max-w-[200px]">
          Aids: {p.aids.map((a) => a.label).join(', ')}
        </div>
      )}
    </div>
  );
}

function PostureTimelineTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PostureTimelinePoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Checks</span>
        <span className="tabular-nums font-bold">
          {p.checks}
          {p.durationCount > 0 ? ` (${p.totalMin}m)` : ''}
        </span>
      </div>
      {p.goodPct !== null && (
        <div className="flex items-center justify-between gap-4 text-cyan-700 dark:text-cyan-400 font-bold">
          <span>Good posture</span>
          <span className="tabular-nums">{p.goodPct}%</span>
        </div>
      )}
      {p.avgPainDuring !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Avg pain during</span>
          <span className="tabular-nums font-bold">{p.avgPainDuring}/10</span>
        </div>
      )}
      {p.positions.length > 0 && (
        <div className="text-[11px] text-[#88909f] max-w-[200px]">
          Positions: {p.positions.join(', ')}
        </div>
      )}
      {p.aids.length > 0 && (
        <div className="text-[11px] text-[#88909f] max-w-[200px]">
          Aids: {p.aids.join(', ')}
        </div>
      )}
    </div>
  );
}

function MoodTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: MoodPoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p || p.mood === null) return null;
  const face = MOOD_FACES[Math.min(5, Math.max(1, Math.round(p.mood))) - 1] ?? '';
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{label}</div>
      <div className="flex items-center justify-between gap-4 font-bold text-[#d97706]">
        <span>Mood</span>
        <span className="tabular-nums">
          {face} {p.mood}/5
        </span>
      </div>
      {p.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5 max-w-[220px]">
          {p.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#f0f4fc] dark:bg-gray-700/70 text-[10px] font-semibold text-[#424753] dark:text-gray-200"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: getMoodTagColor(tag) }}
              />
              {getMoodTagLabel(tag)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function MoodLineDot(props: { cx?: number; cy?: number; index?: number; payload?: MoodPoint }) {
  const { cx, cy, index, payload } = props;
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload || payload.mood === null) {
    return null;
  }
  const { dots, overflowCount } = buildMoodCascadeDots(payload.tags, 4);
  const dir = payload.mood <= 1.5 ? -1 : 1;
  const lastY = cy + dir * (9.5 + Math.max(0, dots.length - 1) * 6.5);
  return (
    <g key={`mood-dot-${index ?? payload.label}`}>
      <circle cx={cx} cy={cy} r={4.5} fill="#d97706" stroke="#ffffff" strokeWidth={1.25} />
      {dots.map((d) => (
        <circle
          key={d.tag}
          cx={cx}
          cy={cy + dir * (9.5 + d.offsetIndex * 6.5)}
          r={2.3}
          fill={d.color}
          fillOpacity={0.92}
        >
          <title>{d.label}</title>
        </circle>
      ))}
      {overflowCount > 0 && (
        <text
          x={cx}
          y={lastY + dir * 8}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={8}
          fontWeight={700}
          fill="#88909f"
        >
          +{overflowCount}
        </text>
      )}
    </g>
  );
}

function MoodTagTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: MoodTagStat }>;
}) {
  if (!active || !payload?.length) return null;
  const t = payload[0]?.payload;
  if (!t) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white">{t.label}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Logged</span>
        <span className="tabular-nums font-bold">
          {t.count}× ({t.sharePct}%)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#88909f]">Avg mood</span>
        <span className="tabular-nums font-bold">{t.avgMood}/5</span>
      </div>
      {t.avgPain !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Same-day pain</span>
          <span className="tabular-nums font-bold">{t.avgPain}/10</span>
        </div>
      )}
      {t.avgClarity !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#88909f]">Same-day clarity</span>
          <span className="tabular-nums font-bold">{t.avgClarity}/5</span>
        </div>
      )}
    </div>
  );
}

function CognitionTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CognitionPoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700 rounded-xl shadow-lg p-3 text-xs space-y-1">
      <div className="font-black text-[#171c22] dark:text-white mb-1">{label}</div>
      {p.focus !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="font-bold text-[#4f46e5]">Focus</span>
          <span className="tabular-nums font-bold">{p.focus}/5</span>
        </div>
      )}
      {p.clarity !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="font-bold text-[#0284c7]">Clarity</span>
          <span className="tabular-nums font-bold">
            {p.clarity}/5 <span className="font-medium text-[#88909f]">(Fog {p.rawBrainFog}/5)</span>
          </span>
        </div>
      )}
      {p.memory !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="font-bold text-[#059669]">Memory</span>
          <span className="tabular-nums font-bold">{p.memory}/5</span>
        </div>
      )}
      {p.medCount !== null && p.medCount > 0 && (
        <div className="pt-1 mt-1 border-t border-[#e4e8f0] dark:border-gray-700">
          <div className="flex items-center justify-between gap-4 text-violet-600 dark:text-violet-400 font-bold">
            <span>Med doses</span>
            <span className="tabular-nums">{p.medCount}</span>
          </div>
          {p.medNames.length > 0 && (
            <div className="text-[11px] text-[#88909f] max-w-[190px]">{p.medNames.join(', ')}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function TrendsView() {
  const { logs, settings, meds, ensureRange } = useAppData();
  const [days, setDays] = useState<Range>(30);
  const [cogMedFilter, setCogMedFilter] = useState<MedOverlayFilter>('off');
  const [painMgmtView, setPainMgmtView] = useState<'effectiveness' | 'sessions'>('effectiveness');

  useEffect(() => {
    ensureRange(days);
  }, [days, ensureRange]);

  const dayKeys = useMemo(() => buildWindowDayKeys(days), [days]);
  const windowLogs = useMemo(() => filterLogsInWindow(logs, dayKeys), [logs, dayKeys]);
  const medMap = useMemo(() => new Map(meds.map((m) => [m.id, m])), [meds]);

  // Build daily buckets in chronological order
  const daily = useMemo(() => {
    const map = new Map<
      string,
      {
        day: string;
        label: string;
        painSum: number;
        painMax: number | null;
        painCount: number;
        medCount: number;
        stretchMin: number;
        weight: number | null;
        moodSum: number;
        moodCount: number;
      }
    >();
    for (const k of dayKeys) {
      map.set(k, {
        day: k,
        label: k.slice(5),
        painSum: 0,
        painMax: null,
        painCount: 0,
        medCount: 0,
        stretchMin: 0,
        weight: null,
        moodSum: 0,
        moodCount: 0,
      });
    }

    // Iterate oldest -> newest so latest weight of day wins
    for (let i = windowLogs.length - 1; i >= 0; i--) {
      const l = windowLogs[i];
      const b = map.get(dayKey(l.at));
      if (!b) continue;
      if (l.type === 'pain') {
        const v = (l.data as PainData).intensity;
        b.painSum += v;
        b.painCount += 1;
        b.painMax = b.painMax === null ? v : Math.max(b.painMax, v);
      } else if (l.type === 'med') {
        if (isPainRelieverMed(l.data as MedData, medMap)) {
          b.medCount += 1;
        }
      } else if (l.type === 'stretch') {
        b.stretchMin += ((l.data as StretchData).durationSec ?? 0) / 60;
      } else if (l.type === 'weight') {
        const w = l.data as WeightData;
        // Normalize to user's display unit
        const val =
          w.unit === settings.weightUnit
            ? w.value
            : settings.weightUnit === 'kg'
              ? w.value * 0.45359237
              : w.value / 0.45359237;
        b.weight = Math.round(val * 10) / 10;
      } else if (l.type === 'mood') {
        b.moodSum += (l.data as MoodData).score;
        b.moodCount += 1;
      }
    }

    return dayKeys.map((k) => {
      const b = map.get(k)!;
      return {
        day: b.day,
        label: b.label,
        avgPain: b.painCount ? Math.round((b.painSum / b.painCount) * 10) / 10 : null,
        maxPain: b.painMax,
        medCount: b.medCount,
        stretchMin: Math.round(b.stretchMin),
        weight: b.weight,
        mood: b.moodCount ? Math.round((b.moodSum / b.moodCount) * 10) / 10 : null,
      };
    });
  }, [windowLogs, dayKeys, settings.weightUnit, medMap]);

  const daysAboveThreshold = useMemo(
    () => daily.filter((d) => d.maxPain !== null && d.maxPain > settings.painThreshold).length,
    [daily, settings.painThreshold],
  );

  const avgPain = useMemo(() => {
    const ps = windowLogs.filter((l) => l.type === 'pain').map((l) => (l.data as PainData).intensity);
    return ps.length ? (ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(1) : '-';
  }, [windowLogs]);

  const falls = useMemo(() => windowLogs.filter((l) => l.type === 'fall') as Array<typeof windowLogs[number] & { data: FallData }>, [windowLogs]);
  const hasWeight = daily.some((d) => d.weight !== null);
  const hasMood = useMemo(() => windowLogs.some((l) => l.type === 'mood'), [windowLogs]);
  const hasCognition = useMemo(() => windowLogs.some((l) => l.type === 'cognition'), [windowLogs]);
  const availableCogMedKinds = useMemo(() => getAvailableMedOverlayKinds(windowLogs, meds), [windowLogs, meds]);
  const hasPainMedsInWindow = useMemo(
    () => windowLogs.some((l) => l.type === 'med' && isPainRelieverMed(l.data as MedData, medMap)),
    [windowLogs, medMap],
  );
  const effectiveCogMedFilter: MedOverlayFilter = useMemo(() => {
    if (cogMedFilter === 'off') return 'off';
    if (!hasPainMedsInWindow) return 'off';
    if (cogMedFilter.startsWith('kind:') && !availableCogMedKinds.includes(cogMedFilter.slice(5))) {
      return 'off';
    }
    return cogMedFilter;
  }, [cogMedFilter, hasPainMedsInWindow, availableCogMedKinds]);
  const moodTimeline = useMemo(() => buildMoodTimeline(windowLogs, daily, days), [windowLogs, daily, days]);
  const moodTagSummary = useMemo(() => buildMoodTagStats(windowLogs), [windowLogs]);
  const cognitionTimeline = useMemo(
    () => buildCognitionTimeline(windowLogs, dayKeys, days, meds, effectiveCogMedFilter),
    [windowLogs, dayKeys, days, meds, effectiveCogMedFilter],
  );
  const cognitionSummary = useMemo(() => summarizeCognitionWindow(windowLogs), [windowLogs]);
  const hasPain = useMemo(() => windowLogs.some((l) => l.type === 'pain'), [windowLogs]);
  const hasPainOrMed = useMemo(
    () => hasPain || hasPainMedsInWindow,
    [hasPain, hasPainMedsInWindow],
  );
  const painTimeline = useMemo(
    () => buildPainTimeline(windowLogs, dayKeys, days, meds),
    [windowLogs, dayKeys, days, meds],
  );
  const painBreakdowns = useMemo(() => buildPainBreakdowns(windowLogs), [windowLogs]);
  const painLocationTimeline = useMemo(
    () => buildPainLocationTimeline(windowLogs, days, settings.weekStart),
    [windowLogs, days, settings.weekStart],
  );
  const hasPosture = useMemo(() => windowLogs.some((l) => l.type === 'posture'), [windowLogs]);
  const postureStats = useMemo(() => buildPostureStats(windowLogs), [windowLogs]);
  const postureTimeline = useMemo(
    () => buildPostureTimeline(windowLogs, dayKeys, days),
    [windowLogs, dayKeys, days],
  );
  const hasStretch = useMemo(() => windowLogs.some((l) => l.type === 'stretch'), [windowLogs]);
  const hasPainMgmt = useMemo(() => windowLogs.some((l) => l.type === 'painMgmt'), [windowLogs]);
  const painMgmtSummary = useMemo(() => buildPainMgmtStats(windowLogs), [windowLogs]);
  const painMgmtTimeline = useMemo(
    () => buildPainMgmtTimeline(windowLogs, dayKeys, days),
    [windowLogs, dayKeys, days],
  );
  const effectivePainMgmtView =
    painMgmtView === 'effectiveness' && painMgmtSummary.effectivenessCount > 0 ? 'effectiveness' : 'sessions';
  const painMgmtChartMethods = useMemo(() => {
    if (effectivePainMgmtView === 'effectiveness') {
      return painMgmtSummary.methods
        .filter((m) => m.avgEffectiveness !== null)
        .slice()
        .sort(
          (a, b) =>
            (b.avgEffectiveness ?? -1) - (a.avgEffectiveness ?? -1) ||
            b.count - a.count ||
            a.label.localeCompare(b.label),
        );
    }
    return painMgmtSummary.methods;
  }, [painMgmtSummary.methods, effectivePainMgmtView]);

  const stretchStats = useMemo(() => buildStretchStats(windowLogs), [windowLogs]);
  const stretchDeltaTimeline = useMemo(
    () => buildStretchDeltaTimeline(windowLogs, days, settings.weekStart),
    [windowLogs, days, settings.weekStart],
  );

  // Adaptive stretch chart data:
  // For short views (<= 7 days): Group by day (or intraday for 1d)
  // For longer views (> 7 days): Group by week
  const isWeeklyGroup = days > 7;
  const stretchTimeline = useMemo(() => {
    if (isWeeklyGroup) {
      const weeks = new Map<string, number>();
      for (const d of daily) {
        const dt = new Date(d.day + 'T00:00:00');
        const offset = settings.weekStart === 'monday' ? (dt.getDay() + 6) % 7 : dt.getDay();
        dt.setDate(dt.getDate() - offset);
        const wk = dayKey(dt).slice(5);
        weeks.set(wk, (weeks.get(wk) ?? 0) + d.stretchMin);
      }
      return [...weeks.entries()].map(([label, minutes]) => ({ label, minutes }));
    }

    if (days === 1) {
      // 1-day intraday stretch entries
      const stretchLogs = windowLogs
        .filter((l) => l.type === 'stretch')
        .slice()
        .reverse();
      if (stretchLogs.length === 0) return [{ label: 'Today', minutes: 0 }];
      return stretchLogs.map((l) => {
        const dt = new Date(l.at);
        const sd = l.data as StretchData;
        const emoji = getStretchEmoji(sd.stretchId, sd.stretchName);
        return {
          label: `${emoji} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          minutes: Math.round(((sd.durationSec ?? 0) / 60) * 10) / 10,
          name: sd.stretchName || 'Stretch',
        };
      });
    }

    // 2d, 3d, 7d: Daily breakdown
    return daily.map((d) => ({
      label: d.label,
      minutes: d.stretchMin,
    }));
  }, [daily, days, isWeeklyGroup, settings.weekStart, windowLogs]);

  // Stretches performed in the past 24 hours for the Daily Stretches card & graph
  const past24hStretches = useMemo(() => {
    const oneDayAgo = Date.now() - 24 * 3600 * 1000;
    return logs
      .filter((l) => l.type === 'stretch' && new Date(l.at).getTime() >= oneDayAgo)
      .map((l) => {
        const sd = l.data as StretchData;
        const mins = Math.round(((sd.durationSec ?? 0) / 60) * 10) / 10;
        return {
          id: l.id,
          at: l.at,
          emoji: getStretchEmoji(sd.stretchId, sd.stretchName),
          name: sd.stretchName || 'Custom Stretch',
          minutes: mins,
          durationSec: sd.durationSec ?? 0,
          reps: sd.reps,
          sets: sd.sets,
          painBefore: sd.painBefore,
          painAfter: sd.painAfter,
        };
      });
  }, [logs]);

  // Visual breakdown graph data for the 24h daily stretches (by stretch type)
  const dailyStretchChartData = useMemo(() => {
    const map = new Map<string, { name: string; emoji: string; minutes: number; count: number }>();
    for (const s of past24hStretches) {
      const existing = map.get(s.name) || { name: s.name, emoji: s.emoji, minutes: 0, count: 0 };
      existing.minutes = Math.round((existing.minutes + s.minutes) * 10) / 10;
      existing.count += 1;
      map.set(s.name, existing);
    }
    return [...map.values()].map((item) => ({
      label: `${item.emoji} ${item.name}`,
      name: item.name,
      emoji: item.emoji,
      minutes: item.minutes,
      count: item.count,
    }));
  }, [past24hStretches]);

  // Similarly for weight: on short ranges (1d, 2d, 3d), render each timestamped weight log
  // so multiple entries in a day don't overwrite each other.
  const weightTimeline = useMemo(() => {
    if (days > 3) return daily;
    const items = windowLogs
      .filter((l) => l.type === 'weight')
      .slice()
      .reverse(); // chronological (oldest to newest)

    if (items.length === 0) return daily;

    return items.map((l) => {
      const dt = new Date(l.at);
      const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const label = days === 1 ? timeStr : `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
      const w = l.data as WeightData;
      const val =
        w.unit === settings.weightUnit
          ? w.value
          : settings.weightUnit === 'kg'
            ? w.value * 0.45359237
            : w.value / 0.45359237;
      return {
        day: dt.toISOString().slice(0, 10),
        label,
        avgPain: null,
        maxPain: null,
        medCount: 0,
        stretchMin: 0,
        weight: Math.round(val * 10) / 10,
        mood: null,
      };
    });
  }, [days, daily, windowLogs, settings.weightUnit]);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 pr-28 sm:pr-32">
        <div className="text-xs font-black uppercase tracking-widest text-[#424753] dark:text-gray-400">
          {days === 1 ? 'Last 24 hours · Today' : `Last ${days} days`}
        </div>
      </div>

      <div className="mb-6 overflow-x-auto -mx-1 px-1 pb-1">
        <Chips
          options={[
            { value: '1', label: '1d' },
            { value: '2', label: '2d' },
            { value: '3', label: '3d' },
            { value: '7', label: '7d' },
            { value: '30', label: '30d' },
            { value: '45', label: '45d' },
            { value: '90', label: '90d' },
            { value: '180', label: '180d' },
          ]}
          value={String(days)}
          onChange={(v) => setDays(Number(v) as Range)}
        />
      </div>

      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className={`${card} p-4`}>
          <div className="text-[10px] font-black uppercase tracking-widest text-[#88909f]">Avg pain</div>
          <div className="text-2xl font-black mt-1 tabular-nums">{avgPain}</div>
        </div>
        <div className={`${card} p-4`}>
          <div className="text-[10px] font-black uppercase tracking-widest text-[#88909f]">Days &gt; {settings.painThreshold}/10</div>
          <div className="text-2xl font-black mt-1 tabular-nums text-red-600">{daysAboveThreshold}</div>
        </div>
        <div className={`${card} p-4`}>
          <div className="text-[10px] font-black uppercase tracking-widest text-[#88909f]">Falls</div>
          <div className="text-2xl font-black mt-1 tabular-nums">{falls.length}</div>
        </div>
      </div>

      {windowLogs.length === 0 ? (
        <div className={card}>
          <Empty icon={TrendingUp} title="No data in this range" hint="Log a few entries to see your trends." />
        </div>
      ) : (
        <div className="space-y-6">
          {hasPainOrMed && (
            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                  Pain vs. medications taken
                </h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 shrink-0">
                  {days <= 3 ? 'Intraday' : 'Daily'}
                </span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={painTimeline}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="pain" domain={[0, 10]} tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="meds" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip content={<PainTooltip />} />
                    <Legend />
                    <ReferenceLine
                      yAxisId="pain"
                      y={settings.painThreshold}
                      stroke="#dc2626"
                      strokeDasharray="4 4"
                      label={{ value: `Threshold (${settings.painThreshold})`, position: 'insideTopRight', fontSize: 10, fill: '#dc2626' }}
                    />
                    <Bar yAxisId="meds" dataKey="medCount" name="Med doses" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="pain"
                      type="monotone"
                      dataKey="maxPain"
                      name={days <= 3 ? 'Pain' : 'Peak pain'}
                      stroke="#dc2626"
                      strokeWidth={2.5}
                      connectNulls
                      dot={{ r: days <= 3 ? 4 : 3 }}
                    />
                    {days > 3 && (
                      <Line
                        yAxisId="pain"
                        type="monotone"
                        dataKey="avgPain"
                        name="Avg pain"
                        stroke="#0051ae"
                        strokeWidth={2}
                        connectNulls
                        dot={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {hasCognition && (
            <div className={`${card} p-5 space-y-4`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                    Cognition (1–5)
                  </h3>
                  <p className="text-xs text-[#88909f] mt-0.5">
                    Higher = sharper · Brain fog inverted to Clarity
                  </p>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 shrink-0">
                  {days <= 3 ? 'Intraday' : 'Daily avg'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#4f46e5]">Focus</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {cognitionSummary.avgFocus ?? '-'}
                    <span className="text-xs font-bold text-[#88909f]">/5</span>
                  </div>
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#0284c7]">Clarity</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {cognitionSummary.avgClarity ?? '-'}
                    <span className="text-xs font-bold text-[#88909f]">/5</span>
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f]">
                    (fog {cognitionSummary.avgBrainFog ?? '-'})
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#059669]">Memory</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {cognitionSummary.avgMemory ?? '-'}
                    <span className="text-xs font-bold text-[#88909f]">/5</span>
                  </div>
                </div>
              </div>

              {hasPainMedsInWindow && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#88909f] mr-1">
                    Med overlay:
                  </span>
                  {(
                    [
                      { value: 'off', label: 'Off' },
                      { value: 'pain', label: 'All pain meds' },
                      ...availableCogMedKinds.map((kind) => ({ value: `kind:${kind}` as MedOverlayFilter, label: kind })),
                    ] as Array<{ value: MedOverlayFilter; label: string }>
                  ).map((opt) => {
                    const active = effectiveCogMedFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCogMedFilter(opt.value)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white dark:bg-gray-800 text-[#424753] dark:text-gray-300 border-[#e4e8f0] dark:border-gray-600 hover:border-violet-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={cognitionTimeline}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="cog" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11 }} width={28} />
                    {effectiveCogMedFilter !== 'off' && (
                      <YAxis yAxisId="meds" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                    )}
                    <Tooltip content={<CognitionTooltip />} />
                    <Legend />
                    {effectiveCogMedFilter !== 'off' && (
                      <Bar
                        yAxisId="meds"
                        dataKey="medCount"
                        name="Med doses"
                        fill="#a78bfa"
                        fillOpacity={0.55}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={24}
                      />
                    )}
                    <Line
                      yAxisId="cog"
                      type="monotone"
                      dataKey="focus"
                      name="Focus"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      connectNulls
                      dot={{ r: 4, fill: '#4f46e5' }}
                    />
                    <Line
                      yAxisId="cog"
                      type="monotone"
                      dataKey="clarity"
                      name="Clarity"
                      stroke="#0284c7"
                      strokeWidth={2.5}
                      connectNulls
                      dot={{ r: 3.5, fill: '#0284c7' }}
                    />
                    <Line
                      yAxisId="cog"
                      type="monotone"
                      dataKey="memory"
                      name="Memory"
                      stroke="#059669"
                      strokeWidth={2.2}
                      strokeDasharray="5 3"
                      connectNulls
                      dot={{ r: 3.5, fill: '#059669' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {hasMood && (
            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                  Mood (1–5)
                </h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                  {days <= 3 ? 'Intraday' : 'Daily avg'}
                </span>
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={moodTimeline} margin={{ top: 10, right: 12, bottom: 8, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      domain={[1, 5]}
                      ticks={[1, 2, 3, 4, 5]}
                      tick={{ fontSize: 12 }}
                      tickFormatter={(val: number) => (MOOD_FACES[val - 1] ? `${MOOD_FACES[val - 1]} ${val}` : String(val))}
                      width={38}
                    />
                    <Tooltip content={<MoodTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="mood"
                      name="Mood"
                      stroke="#d97706"
                      strokeWidth={2.5}
                      connectNulls
                      dot={MoodLineDot}
                      activeDot={{ r: 5.5, fill: '#d97706', stroke: '#ffffff', strokeWidth: 1.5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {moodTagSummary.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-[#88909f]">
                  {MOOD_TAG_LEGEND.map((item) => (
                    <span
                      key={item.tone}
                      title={item.sample}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#424753] dark:text-gray-300"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </span>
                  ))}
                  <span className="text-[10px] text-[#88909f]">Smaller dots = mood tags</span>
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-[#e4e8f0] dark:border-gray-700">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                    Mood tags
                  </h4>
                  <span className="text-xs font-bold text-[#88909f] tabular-nums">
                    {moodTagSummary.taggedMoodLogs}/{moodTagSummary.totalMoodLogs} tagged
                  </span>
                </div>

                {moodTagSummary.tags.length === 0 ? (
                  <p className="text-xs text-[#88909f]">
                    No mood tags in this range — add tags when logging mood to see patterns here.
                  </p>
                ) : (
                  <>
                    <div style={{ height: Math.max(120, moodTagSummary.tags.length * 30 + 24) }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={moodTagSummary.tags}
                          layout="vertical"
                          margin={{ left: 4, right: 16, top: 4, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="label" width={92} tick={{ fontSize: 11 }} />
                          <Tooltip content={<MoodTagTooltip />} />
                          <Bar dataKey="count" name="Entries" radius={[0, 6, 6, 0]} maxBarSize={20}>
                            {moodTagSummary.tags.map((t) => (
                              <Cell key={t.tag} fill={t.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-1.5 mt-3">
                      {moodTagSummary.tags.map((t) => {
                        const face = MOOD_FACES[Math.min(5, Math.max(1, Math.round(t.avgMood))) - 1] ?? '';
                        return (
                          <div
                            key={t.tag}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/60 dark:border-gray-700/60 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                              <span className="font-bold text-slate-800 dark:text-slate-200">{t.label}</span>
                              <span className="text-[#88909f] tabular-nums">
                                {t.count}× ({t.sharePct}%)
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] font-semibold text-[#424753] dark:text-gray-300 tabular-nums">
                              <span>
                                Mood {face} {t.avgMood}/5
                              </span>
                              <span>Pain {t.avgPain !== null ? `${t.avgPain}/10` : '—'}</span>
                              <span>Clarity {t.avgClarity !== null ? `${t.avgClarity}/5` : '—'}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#88909f] mt-2">
                      Pain &amp; Clarity show same-day averages on days with each tag.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {hasWeight && (
            <div className={`${card} p-5`}>
              <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-3">
                Weight ({settings.weightUnit})
              </h3>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightTimeline}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                    <Tooltip cursor={false} />
                    {settings.goals.targetWeight ? (
                      <ReferenceLine
                        y={settings.goals.targetWeight}
                        stroke="#059669"
                        strokeDasharray="4 4"
                        label={{ value: `Goal (${settings.goals.targetWeight})`, position: 'insideTopRight', fontSize: 10, fill: '#059669' }}
                      />
                    ) : null}
                    <Line type="monotone" dataKey="weight" name={`Weight (${settings.weightUnit})`} stroke="#0051ae" strokeWidth={2.5} connectNulls dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {hasPain && (
            <div className={`${card} p-5 space-y-5`}>
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                  Pain patterns &amp; body map
                </h3>
                <p className="text-xs text-[#88909f] mt-0.5">
                  Where pain has appeared, intensity over time (0–10 NRS), type, qualities &amp; triggers
                </p>
              </div>

              {painBreakdowns.byLocation.length > 0 ? (
                <PainBodyHeatmap breakdowns={painBreakdowns} timeline={painLocationTimeline} />
              ) : (
                <p className="text-xs text-[#88909f] bg-[#f0f4fc]/60 dark:bg-gray-800/50 rounded-xl p-3">
                  No body-map locations logged in this range — tap left/right regions when logging pain to visualize movement over time.
                </p>
              )}

              {painBreakdowns.byType.length > 0 && (
                <div className="pt-4 border-t border-[#e4e8f0] dark:border-gray-700">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2.5">
                    Pain type
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {painBreakdowns.byType.map((t) => (
                      <div
                        key={t.type}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/70 dark:border-gray-700/70 text-xs"
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                        <span className="font-bold text-slate-800 dark:text-slate-200">{t.label}</span>
                        <span className="text-[#88909f] tabular-nums">
                          {t.count}× ({t.sharePct}%) · avg {t.avgIntensity}/10
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[#e4e8f0] dark:border-gray-700">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                      Qualities
                    </h4>
                    <span className="text-[11px] font-bold text-[#88909f] tabular-nums">
                      {painBreakdowns.taggedQualitiesCount}/{painBreakdowns.totalPainLogs} logged
                    </span>
                  </div>
                  {painBreakdowns.byQuality.length === 0 ? (
                    <p className="text-xs text-[#88909f]">No pain qualities tagged yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {painBreakdowns.byQuality.map((q) => (
                        <div key={q.value} className="space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{q.label}</span>
                            <span className="text-[11px] text-[#88909f] tabular-nums">
                              {q.count}× · avg {q.avgIntensity}/10
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#f0f4fc] dark:bg-gray-700 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.max(8, q.sharePct)}%`, backgroundColor: painColor(q.avgIntensity) }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                      Triggers
                    </h4>
                    <span className="text-[11px] font-bold text-[#88909f] tabular-nums">
                      {painBreakdowns.taggedTriggersCount}/{painBreakdowns.totalPainLogs} logged
                    </span>
                  </div>
                  {painBreakdowns.byTrigger.length === 0 ? (
                    <p className="text-xs text-[#88909f]">No triggers tagged yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {painBreakdowns.byTrigger.map((t) => (
                        <div key={t.value} className="space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{t.label}</span>
                            <span className="text-[11px] text-[#88909f] tabular-nums">
                              {t.count}× · avg {t.avgIntensity}/10
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#f0f4fc] dark:bg-gray-700 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.max(8, t.sharePct)}%`, backgroundColor: painColor(t.avgIntensity) }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {hasPainMgmt && (
            <div className={`${card} p-5 space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                    Pain relief (non-med)
                  </h3>
                  <p className="text-xs text-[#88909f] mt-0.5">
                    Frequency, duration &amp; self-rated effectiveness (0–10)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {painMgmtSummary.effectivenessCount > 0 && (
                    <div className="flex rounded-full border border-[#e4e8f0] dark:border-gray-700 p-0.5 bg-[#f0f4fc]/70 dark:bg-gray-800">
                      {(
                        [
                          { value: 'effectiveness', label: 'By relief' },
                          { value: 'sessions', label: 'By sessions' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={effectivePainMgmtView === opt.value}
                          onClick={() => setPainMgmtView(opt.value)}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                            effectivePainMgmtView === opt.value
                              ? 'bg-pink-600 text-white'
                              : 'text-[#424753] dark:text-gray-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-pink-50 text-pink-700 dark:bg-pink-950/40 dark:text-pink-300 shrink-0">
                    {days <= 3 ? 'Intraday' : 'Daily avg'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-pink-50/70 dark:bg-pink-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-pink-600 dark:text-pink-400">
                    Sessions
                  </div>
                  <div className="text-lg font-black tabular-nums mt-0.5">{painMgmtSummary.totalSessions}</div>
                  {painMgmtSummary.topMethod && (
                    <div className="text-[10px] font-semibold text-[#88909f] truncate">
                      Top: {painMgmtSummary.topMethod.label}
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#0284c7]">Duration</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {painMgmtSummary.durationCount > 0 ? `${painMgmtSummary.totalMin}m` : '-'}
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f]">
                    {painMgmtSummary.avgMin !== null ? `avg ${painMgmtSummary.avgMin}m` : 'not logged'}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#059669]">Avg relief</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {painMgmtSummary.avgEffectiveness !== null ? painMgmtSummary.avgEffectiveness : '-'}
                    <span className="text-xs font-bold text-[#88909f]">/10</span>
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f] truncate">
                    {painMgmtSummary.mostEffective ? `Best: ${painMgmtSummary.mostEffective.label}` : 'unrated'}
                  </div>
                </div>
              </div>

              <div style={{ height: Math.max(120, painMgmtChartMethods.length * 30 + 24) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={painMgmtChartMethods}
                    layout="vertical"
                    margin={{ left: 4, right: 16, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                    <XAxis
                      type="number"
                      domain={effectivePainMgmtView === 'effectiveness' ? [0, 10] : [0, 'auto']}
                      allowDecimals={effectivePainMgmtView === 'effectiveness'}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis type="category" dataKey="label" width={92} tick={{ fontSize: 11 }} />
                    <Tooltip content={<PainMgmtMethodTooltip />} />
                    <Bar
                      dataKey={effectivePainMgmtView === 'effectiveness' ? 'avgEffectiveness' : 'count'}
                      name={effectivePainMgmtView === 'effectiveness' ? 'Avg relief' : 'Sessions'}
                      radius={[0, 6, 6, 0]}
                      maxBarSize={20}
                    >
                      {painMgmtChartMethods.map((m) => (
                        <Cell key={m.method} fill={m.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5">
                {painMgmtSummary.methods.map((m) => (
                  <div
                    key={m.method}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/60 dark:border-gray-700/60 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                      <span className="font-bold text-slate-800 dark:text-slate-200">{m.label}</span>
                      <span className="text-[#88909f] tabular-nums">
                        {m.count}× ({m.sharePct}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold text-[#424753] dark:text-gray-300 tabular-nums">
                      <span>
                        {m.durationCount > 0 ? `${m.totalMin}m (avg ${m.avgMin}m)` : '— min'}
                      </span>
                      <span>
                        Relief {m.avgEffectiveness !== null ? `${m.avgEffectiveness}/10` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {painMgmtSummary.effectivenessCount > 0 && (
                <div className="pt-3 border-t border-[#e4e8f0] dark:border-gray-700">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2">
                    Effectiveness over time
                  </h4>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={painMgmtTimeline}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="eff" domain={[0, 10]} tick={{ fontSize: 11 }} width={28} />
                        <YAxis yAxisId="cnt" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                        <Tooltip content={<PainMgmtTimelineTooltip />} />
                        <Legend />
                        <Bar
                          yAxisId="cnt"
                          dataKey="sessions"
                          name="Sessions"
                          fill="#f472b6"
                          fillOpacity={0.35}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={22}
                        />
                        <Line
                          yAxisId="eff"
                          type="monotone"
                          dataKey="avgEffectiveness"
                          name="Avg relief (0–10)"
                          stroke="#db2777"
                          strokeWidth={2.5}
                          connectNulls
                          dot={{ r: 3.5, fill: '#db2777' }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {hasPosture && (
            <div className={`${card} p-5 space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                    Posture checks
                  </h3>
                  <p className="text-xs text-[#88909f] mt-0.5">
                    Position, quality, duration, aids &amp; pain during
                  </p>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300 shrink-0">
                  {days <= 3 ? 'Intraday' : 'Daily'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-cyan-50/70 dark:bg-cyan-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#0891b2]">Checks</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">{postureStats.totalChecks}</div>
                  <div className="text-[10px] font-semibold text-[#88909f] truncate">
                    {postureStats.topPosition ? `Top: ${postureStats.topPosition.label}` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#059669]">Good posture</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">{postureStats.goodPct}%</div>
                  <div className="text-[10px] font-semibold text-[#88909f] tabular-nums">
                    {postureStats.goodCount}/{postureStats.totalChecks} checks
                  </div>
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#0284c7]">Duration</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {postureStats.durationCount > 0 ? `${postureStats.totalMin}m` : '-'}
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f]">
                    {postureStats.avgMin !== null ? `avg ${postureStats.avgMin}m` : 'not logged'}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#d97706]">Pain during</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {postureStats.avgPainDuring !== null ? postureStats.avgPainDuring : '-'}
                    <span className="text-xs font-bold text-[#88909f]">/10</span>
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f]">
                    {postureStats.painCount > 0 ? `${postureStats.painCount} rated` : 'unrated'}
                  </div>
                </div>
              </div>

              {postureStats.positions.length > 0 && (
                <div style={{ height: Math.max(120, postureStats.positions.length * 30 + 24) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={postureStats.positions}
                      layout="vertical"
                      margin={{ left: 4, right: 16, top: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="label" width={92} tick={{ fontSize: 11 }} />
                      <Tooltip content={<PosturePositionTooltip />} />
                      <Bar dataKey="count" name="Checks" radius={[0, 6, 6, 0]} maxBarSize={20}>
                        {postureStats.positions.map((p) => (
                          <Cell key={p.position} fill={p.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="space-y-1.5">
                {postureStats.positions.map((p) => (
                  <div
                    key={p.position}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/60 dark:border-gray-700/60 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="font-bold text-slate-800 dark:text-slate-200">{p.label}</span>
                      <span className="text-[#88909f] tabular-nums">
                        {p.count}× ({p.sharePct}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold text-[#424753] dark:text-gray-300 tabular-nums">
                      <span>Good {p.goodPct}%</span>
                      <span>{p.durationCount > 0 ? `${p.totalMin}m (avg ${p.avgMin}m)` : '— min'}</span>
                      <span>Pain {p.avgPainDuring !== null ? `${p.avgPainDuring}/10` : '—'}</span>
                    </div>
                    {p.aids.length > 0 && (
                      <div className="w-full text-[10px] text-[#88909f]">
                        Aids: {p.aids.map((a) => `${a.label} (${a.count})`).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2">
                    Quality breakdown
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {postureStats.qualities.map((q) => (
                      <span
                        key={q.quality}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#f0f4fc]/70 dark:bg-gray-800 px-2.5 py-1 text-[11px] font-semibold text-[#424753] dark:text-gray-300 tabular-nums"
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: q.color }} />
                        {q.label}: {q.count} ({q.sharePct}%)
                      </span>
                    ))}
                  </div>
                </div>
                {postureStats.aids.length > 0 && (
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2">
                      Aids used
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {postureStats.aids.map((a) => (
                        <span
                          key={a.aid}
                          className="inline-flex items-center rounded-full bg-cyan-50/80 dark:bg-cyan-950/40 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 dark:text-cyan-300 tabular-nums"
                        >
                          {a.label}: {a.count} ({a.sharePct}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#e4e8f0] dark:border-gray-700">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2">
                  Posture timeline
                </h4>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={postureTimeline}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="cnt" allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                      <YAxis yAxisId="good" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} width={32} />
                      <Tooltip content={<PostureTimelineTooltip />} />
                      <Legend />
                      <Bar
                        yAxisId="cnt"
                        dataKey="checks"
                        name="Checks"
                        fill="#0891b2"
                        fillOpacity={0.45}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                      />
                      <Line
                        yAxisId="good"
                        type="monotone"
                        dataKey="goodPct"
                        name="Good posture (%)"
                        stroke="#059669"
                        strokeWidth={2.5}
                        connectNulls
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {hasStretch && (
            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                  Stretch minutes
                </h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {isWeeklyGroup ? 'Weekly total' : days === 1 ? 'Intraday' : 'Daily'}
                </span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stretchTimeline}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="minutes" name="Minutes" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {days === 1 && past24hStretches.length > 0 && (
            <div className={`${card} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                  Daily Stretches (Past 24h)
                </h3>
                <span className="text-xs font-bold text-[#88909f]">
                  {past24hStretches.length} {past24hStretches.length === 1 ? 'session' : 'sessions'}
                </span>
              </div>

              {/* Graphical Visual Breakdown for Past 24h Stretches */}
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyStretchChartData} layout="vertical" margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                    <XAxis type="number" unit="m" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="label" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} min (${item.payload.count} ${item.payload.count === 1 ? 'session' : 'sessions'})`,
                        'Duration',
                      ]}
                    />
                    <Bar dataKey="minutes" name="Minutes" fill="#059669" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {past24hStretches.map((s) => {
                  const hasDelta = typeof s.painBefore === 'number' && typeof s.painAfter === 'number';
                  const delta = hasDelta ? Math.round((s.painAfter! - s.painBefore!) * 10) / 10 : null;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/60 dark:border-gray-700/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg shrink-0" role="img" aria-label={s.name}>
                          {s.emoji}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold truncate text-slate-800 dark:text-slate-200">
                              {s.name}
                            </span>
                            {hasDelta && delta !== null && (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                                  delta < 0
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : delta > 0
                                      ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                      : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                }`}
                              >
                                {s.painBefore}→{s.painAfter} ({formatDeltaLabel(delta)})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#88909f]">
                            {[
                              s.durationSec ? `${s.minutes} min (${s.durationSec}s)` : null,
                              s.reps ? `${s.reps} reps` : null,
                              s.sets ? `${s.sets} sets` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-[#88909f] shrink-0">
                        {fmtDate(s.at)} · {fmtTime(s.at)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {stretchDeltaTimeline.length > 0 && (
                <div className="pt-3 border-t border-[#e4e8f0] dark:border-gray-700">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300 mb-2">
                    Pain before vs. after stretch
                  </h4>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={stretchDeltaTimeline}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} width={28} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="painBefore"
                          name="Pain before"
                          stroke="#f97316"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                          dot={{ r: 3, fill: '#f97316' }}
                        />
                        <Line
                          type="monotone"
                          dataKey="painAfter"
                          name="Pain after"
                          stroke="#059669"
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: '#059669' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {days > 1 && hasStretch && (
            <div className={`${card} p-5 space-y-4`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                    Stretch breakdown (Last {days}d)
                  </h3>
                  <p className="text-xs text-[#88909f] mt-0.5">
                    Duration, sets, reps &amp; pre/post pain delta across active range
                  </p>
                </div>
                <span className="text-xs font-bold text-[#88909f] shrink-0">
                  {stretchStats.summary.totalSessions} {stretchStats.summary.totalSessions === 1 ? 'session' : 'sessions'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#059669]">Time</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">{stretchStats.summary.totalMin}m</div>
                  <div className="text-[10px] font-semibold text-[#88909f]">
                    {stretchStats.summary.totalSessions} sessions
                  </div>
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#0284c7]">Volume</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {stretchStats.summary.totalSets > 0 || stretchStats.summary.totalReps > 0
                      ? `${stretchStats.summary.totalSets}×${stretchStats.summary.totalReps}`
                      : '-'}
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f]">sets · reps totals</div>
                </div>
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-center">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#d97706]">Pain delta</div>
                  <div className="text-lg font-black tabular-nums mt-0.5">
                    {stretchStats.summary.avgDelta !== null ? formatDeltaLabel(stretchStats.summary.avgDelta) : '-'}
                  </div>
                  <div className="text-[10px] font-semibold text-[#88909f] tabular-nums">
                    {stretchStats.summary.completeDeltaCount > 0
                      ? `${stretchStats.summary.avgPainBefore}→${stretchStats.summary.avgPainAfter} (${stretchStats.summary.completeDeltaCount} rated)`
                      : 'not rated yet'}
                  </div>
                </div>
              </div>

              <div style={{ height: Math.max(120, stretchStats.byType.length * 32 + 24) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stretchStats.byType.map((t) => ({
                      ...t,
                      label: `${t.emoji} ${t.name}`,
                    }))}
                    layout="vertical"
                    margin={{ left: 10, right: 20, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                    <XAxis type="number" unit="m" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} min (${item.payload.sessions}×)`,
                        'Duration',
                      ]}
                    />
                    <Bar dataKey="totalMin" name="Minutes" fill="#059669" radius={[0, 6, 6, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {stretchStats.byType.map((s) => (
                  <div
                    key={s.name}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#f0f4fc]/60 dark:bg-gray-800/50 border border-[#e4e8f0]/60 dark:border-gray-700/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg shrink-0" role="img" aria-label={s.name}>
                        {s.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate text-slate-800 dark:text-slate-200">{s.name}</div>
                        <div className="text-xs text-[#88909f] tabular-nums">
                          {[
                            `${s.sessions}×`,
                            `${s.totalMin}m`,
                            s.totalSets > 0 ? `${s.totalSets} sets` : null,
                            s.totalReps > 0 ? `${s.totalReps} reps` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                    {s.avgDelta !== null && (
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full tabular-nums shrink-0 ${
                          s.avgDelta < 0
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : s.avgDelta > 0
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                              : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {s.avgPainBefore}→{s.avgPainAfter} ({formatDeltaLabel(s.avgDelta)})
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {stretchDeltaTimeline.length > 0 && (
                <div className="pt-3 border-t border-[#e4e8f0] dark:border-gray-700">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
                      Pain before vs. after stretch
                    </h4>
                    <span className="text-[11px] font-semibold text-[#88909f] tabular-nums">
                      {stretchStats.summary.improvedCount} improved · {stretchStats.summary.unchangedCount} same · {stretchStats.summary.worsenedCount} higher
                    </span>
                  </div>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={stretchDeltaTimeline}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} width={28} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="painBefore"
                          name="Pain before"
                          stroke="#f97316"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                          connectNulls
                          dot={{ r: 3, fill: '#f97316' }}
                        />
                        <Line
                          type="monotone"
                          dataKey="painAfter"
                          name="Pain after"
                          stroke="#059669"
                          strokeWidth={2.5}
                          connectNulls
                          dot={{ r: 3.5, fill: '#059669' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {falls.length > 0 && (
            <>
              <SectionTitle>Falls timeline</SectionTitle>
              <div className={`${card} p-4 space-y-2`}>
                {falls.map((f) => (
                  <div key={f.id} className="flex items-start gap-3 py-2 border-b last:border-b-0 border-[#e4e8f0] dark:border-gray-700">
                    <TriangleAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold">{summarize(f)}</div>
                      {f.data.injuryDetails && <div className="text-xs text-red-600">{f.data.injuryDetails}</div>}
                      {f.notes && <div className="text-xs text-[#88909f]">{f.notes}</div>}
                    </div>
                    <div className="text-xs text-[#88909f] shrink-0">
                      {fmtDate(f.at)} · {fmtTime(f.at)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
