import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PainBreakdowns, PainLocationTimeline, PainSliceLocationStat } from '../lib/pain';
import { formatLocationLabel } from '../lib/pain';
import { painColor } from './ui';

interface ZoneRect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
}

// Posterior (back-facing) silhouette: viewer left = Left (L), viewer right = Right (R)
const BODY_ZONES: ZoneRect[] = [
  // Lower back
  { key: 'lowerBack:left', x: 74, y: 84, w: 34, h: 38, rx: 10 },
  { key: 'lowerBack:right', x: 112, y: 84, w: 34, h: 38, rx: 10 },
  // Hip (outer lateral pelvis)
  { key: 'hip:left', x: 52, y: 118, w: 19, h: 42, rx: 9 },
  { key: 'hip:right', x: 149, y: 118, w: 19, h: 42, rx: 9 },
  // Buttock
  { key: 'buttock:left', x: 73, y: 126, w: 35, h: 38, rx: 14 },
  { key: 'buttock:right', x: 112, y: 126, w: 35, h: 38, rx: 14 },
  // Back of thigh
  { key: 'thigh:left', x: 70, y: 169, w: 34, h: 52, rx: 12 },
  { key: 'thigh:right', x: 116, y: 169, w: 34, h: 52, rx: 12 },
  // Knee
  { key: 'knee:left', x: 72, y: 225, w: 31, h: 24, rx: 10 },
  { key: 'knee:right', x: 117, y: 225, w: 31, h: 24, rx: 10 },
  // Calf / shin
  { key: 'calf:left', x: 73, y: 253, w: 29, h: 48, rx: 11 },
  { key: 'calf:right', x: 118, y: 253, w: 29, h: 48, rx: 11 },
  // Foot / toes
  { key: 'foot:left', x: 64, y: 305, w: 39, h: 20, rx: 8 },
  { key: 'foot:right', x: 117, y: 305, w: 39, h: 20, rx: 8 },
];

export function PainBodyHeatmap({
  breakdowns,
  timeline,
}: {
  breakdowns: PainBreakdowns;
  timeline: PainLocationTimeline;
}) {
  const [selectedSliceId, setSelectedSliceId] = useState<string>('all');
  const [metric, setMetric] = useState<'avg' | 'max'>('avg');
  const [selectedZone, setSelectedZone] = useState<string | null>(null);

  const sliceIndex = useMemo(() => {
    if (selectedSliceId === 'all') return -1;
    return timeline.slices.findIndex((s) => s.id === selectedSliceId);
  }, [selectedSliceId, timeline.slices]);

  const effectiveSliceId = sliceIndex === -1 ? 'all' : selectedSliceId;

  const activeStats = useMemo<Record<string, PainSliceLocationStat>>(() => {
    if (effectiveSliceId !== 'all' && sliceIndex >= 0) {
      return timeline.slices[sliceIndex].byLocation;
    }
    const map: Record<string, PainSliceLocationStat> = {};
    for (const loc of breakdowns.byLocation) {
      map[loc.key] = {
        count: loc.count,
        avgIntensity: loc.avgIntensity,
        maxIntensity: loc.maxIntensity,
      };
    }
    return map;
  }, [effectiveSliceId, sliceIndex, timeline.slices, breakdowns.byLocation]);

  const activeSliceLabel =
    effectiveSliceId === 'all'
      ? `All window (${breakdowns.totalPainLogs} ${breakdowns.totalPainLogs === 1 ? 'log' : 'logs'})`
      : `${timeline.slices[sliceIndex]?.label ?? ''} (${timeline.slices[sliceIndex]?.painCount ?? 0} ${
          timeline.slices[sliceIndex]?.painCount === 1 ? 'log' : 'logs'
        })`;

  const selectedZoneStat = selectedZone ? activeStats[selectedZone] : undefined;

  const stepSlice = (dir: -1 | 1) => {
    if (timeline.slices.length === 0) return;
    if (effectiveSliceId === 'all') {
      setSelectedSliceId(dir === -1 ? timeline.slices[timeline.slices.length - 1].id : timeline.slices[0].id);
      return;
    }
    const nextIdx = sliceIndex + dir;
    if (nextIdx < 0 || nextIdx >= timeline.slices.length) {
      setSelectedSliceId('all');
    } else {
      setSelectedSliceId(timeline.slices[nextIdx].id);
    }
  };

  const getVal = (s: PainSliceLocationStat) => (metric === 'avg' ? s.avgIntensity : s.maxIntensity);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepSlice(-1)}
            disabled={timeline.slices.length === 0}
            aria-label="Previous time slice"
            className="p-1.5 rounded-lg bg-[#f0f4fc] dark:bg-gray-700 text-[#424753] dark:text-gray-300 hover:bg-[#e4e8f0] dark:hover:bg-gray-600 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-[#171c22] dark:text-white px-2">
            {activeSliceLabel}
          </span>
          <button
            type="button"
            onClick={() => stepSlice(1)}
            disabled={timeline.slices.length === 0}
            aria-label="Next time slice"
            className="p-1.5 rounded-lg bg-[#f0f4fc] dark:bg-gray-700 text-[#424753] dark:text-gray-300 hover:bg-[#e4e8f0] dark:hover:bg-gray-600 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {effectiveSliceId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedSliceId('all')}
              className="text-[11px] font-bold text-[#0051ae] dark:text-blue-400 hover:underline ml-1"
            >
              Show all
            </button>
          )}
        </div>

        <div className="flex rounded-full border border-[#e4e8f0] dark:border-gray-700 p-0.5 bg-[#f0f4fc]/70 dark:bg-gray-800">
          {(
            [
              { value: 'avg', label: 'Avg NRS' },
              { value: 'max', label: 'Peak NRS' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={metric === opt.value}
              onClick={() => setMetric(opt.value)}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors ${
                metric === opt.value ? 'bg-red-600 text-white' : 'text-[#424753] dark:text-gray-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-[220px_1fr] gap-4 items-start">
        {/* Posterior 2D Anatomical Body Map */}
        <div className="flex flex-col items-center rounded-2xl bg-[#f0f4fc]/60 dark:bg-gray-900/40 border border-[#e4e8f0]/70 dark:border-gray-700/70 p-3">
          <div className="flex items-center justify-between w-full text-[10px] font-black uppercase tracking-widest text-[#88909f] mb-1 px-2">
            <span>Left</span>
            <span>Posterior</span>
            <span>Right</span>
          </div>
          <svg
            viewBox="0 0 220 335"
            className="w-full max-w-[200px] h-auto select-none"
            role="img"
            aria-label="Posterior body pain heatmap"
          >
            {/* Subtle silhouette frame (head, shoulders/torso, spine midline) */}
            <circle cx="110" cy="22" r="14" className="fill-slate-200/70 dark:fill-slate-700/60" />
            <rect x="66" y="42" width="88" height="42" rx="18" className="fill-slate-200/70 dark:fill-slate-700/60" />
            <rect x="44" y="48" width="20" height="72" rx="10" className="fill-slate-200/60 dark:fill-slate-700/50" />
            <rect x="156" y="48" width="20" height="72" rx="10" className="fill-slate-200/60 dark:fill-slate-700/50" />
            <line
              x1="110"
              y1="44"
              x2="110"
              y2="162"
              className="stroke-slate-400/50 dark:stroke-slate-500/50"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />

            {BODY_ZONES.map((z) => {
              const stat = activeStats[z.key];
              const val = stat ? getVal(stat) : null;
              const fill = val !== null ? painColor(val) : undefined;
              const isSelected = selectedZone === z.key;
              const label = formatLocationLabel(z.key);
              const titleText = stat
                ? `${label}: Avg ${stat.avgIntensity}/10 · Peak ${stat.maxIntensity}/10 (${stat.count}×)`
                : `${label}: no pain logged`;

              return (
                <g
                  key={z.key}
                  onClick={() => setSelectedZone((prev) => (prev === z.key ? null : z.key))}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={titleText}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedZone((prev) => (prev === z.key ? null : z.key));
                    }
                  }}
                >
                  <title>{titleText}</title>
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    rx={z.rx ?? 8}
                    fill={fill}
                    className={
                      fill
                        ? 'transition-all duration-200'
                        : 'fill-slate-200/80 dark:fill-slate-700/70 hover:fill-slate-300 dark:hover:fill-slate-600 transition-colors'
                    }
                    stroke={isSelected ? '#171c22' : 'rgba(255,255,255,0.65)'}
                    strokeWidth={isSelected ? 2.5 : 1}
                    fillOpacity={val !== null ? 0.88 : 1}
                  />
                  {val !== null && (
                    <text
                      x={z.x + z.w / 2}
                      y={z.y + z.h / 2 + 4}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="800"
                      fill="#ffffff"
                      style={{ textShadow: '0 1px 2px rgba(0,0,0,0.45)' }}
                    >
                      {Number.isInteger(val) ? val : val.toFixed(1)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Compact NRS legend */}
          <div className="flex items-center justify-center gap-2 mt-2 flex-wrap text-[10px] font-bold text-[#424753] dark:text-gray-400">
            {[
              { label: '0–2', v: 1 },
              { label: '3–4', v: 4 },
              { label: '5–6', v: 6 },
              { label: '7–8', v: 8 },
              { label: '9–10', v: 10 },
            ].map((item) => (
              <span key={item.label} className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: painColor(item.v) }} />
                {item.label}
              </span>
            ))}
          </div>

          {selectedZone && (
            <div className="mt-2.5 w-full text-center text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-[#e4e8f0] dark:border-gray-700">
              <span className="font-black">{formatLocationLabel(selectedZone)}</span>
              {selectedZoneStat ? (
                <span className="text-[#424753] dark:text-gray-300 tabular-nums">
                  {' '}
                  · {selectedZoneStat.count}× · Avg {selectedZoneStat.avgIntensity}/10 · Peak {selectedZoneStat.maxIntensity}/10
                </span>
              ) : (
                <span className="text-[#88909f]"> · no logs in selection</span>
              )}
            </div>
          )}
        </div>

        {/* Region × Time Intensity Matrix */}
        <div className="min-w-0">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#424753] dark:text-gray-300">
              Location intensity over time ({timeline.mode === 'weekly' ? 'weekly' : timeline.mode === 'daily' ? 'daily' : 'intraday'})
            </h4>
          </div>
          {timeline.slices.length === 0 || timeline.activeLocations.length === 0 ? (
            <p className="text-xs text-[#88909f]">
              Tap body regions when logging pain to track movement and intensity across time.
            </p>
          ) : (
            <div className="overflow-x-auto pb-1">
              <table className="w-full border-separate border-spacing-1 text-[11px]">
                <thead>
                  <tr>
                    <th className="text-left font-bold text-[#88909f] sticky left-0 bg-white dark:bg-gray-800 pr-2 py-1 whitespace-nowrap">
                      Region
                    </th>
                    {timeline.slices.map((s) => {
                      const active = effectiveSliceId === s.id;
                      return (
                        <th key={s.id} className="p-0">
                          <button
                            type="button"
                            onClick={() => setSelectedSliceId((prev) => (prev === s.id ? 'all' : s.id))}
                            className={`w-full min-w-[42px] px-1.5 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-red-600 text-white'
                                : 'text-[#424753] dark:text-gray-300 hover:bg-[#f0f4fc] dark:hover:bg-gray-700'
                            }`}
                            title={`Show ${s.label} on body map (${s.painCount} logs)`}
                          >
                            {s.label}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {timeline.activeLocations.map((loc) => (
                    <tr key={loc.key}>
                      <td className="font-bold text-[#424753] dark:text-gray-300 sticky left-0 bg-white dark:bg-gray-800 pr-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedZone((prev) => (prev === loc.key ? null : loc.key))}
                          className={`text-left hover:underline ${selectedZone === loc.key ? 'text-red-600 dark:text-red-400' : ''}`}
                        >
                          {loc.label}
                        </button>
                      </td>
                      {timeline.slices.map((s) => {
                        const cell = s.byLocation[loc.key];
                        const val = cell ? getVal(cell) : null;
                        const activeCol = effectiveSliceId === s.id;
                        return (
                          <td key={`${loc.key}-${s.id}`} className="p-0 text-center">
                            {val !== null ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSliceId(s.id);
                                  setSelectedZone(loc.key);
                                }}
                                style={{ backgroundColor: painColor(val) }}
                                className={`w-full min-w-[42px] h-7 rounded-md text-white font-black tabular-nums text-[10px] transition-transform ${
                                  activeCol ? 'ring-2 ring-[#171c22] dark:ring-white' : 'hover:scale-105'
                                }`}
                                title={`${loc.label} · ${s.label} · Avg ${cell.avgIntensity}/10 · Peak ${cell.maxIntensity}/10 (${cell.count}×)`}
                              >
                                {Number.isInteger(val) ? val : val.toFixed(1)}
                              </button>
                            ) : (
                              <div className="w-full min-w-[42px] h-7 rounded-md bg-[#f0f4fc]/70 dark:bg-gray-700/40" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-[#88909f] mt-1.5">
                Tap any column header or cell to inspect that period on the body map.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
