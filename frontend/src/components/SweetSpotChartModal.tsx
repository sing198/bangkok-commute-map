import { useMemo, useState } from 'react';
import {
  Clock,
  Heart,
  MapPin,
  Sparkles,
  TrainFront,
  TrendingDown,
  X,
} from 'lucide-react';
import type { ListingResult } from '../types/commute';
import {
  getListingDisplayTitle,
  getStationDisplayName,
  useI18n,
} from '../utils/i18n';
import { getListingRentRange } from '../utils/rentPricing';
import {
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  type TransitLineKey,
} from '../utils/transitLines';

interface SweetSpotChartModalProps {
  open: boolean;
  listings: ListingResult[];
  isDualMode: boolean;
  savedIds: Set<string>;
  onSelectListing: (listing: ListingResult) => void;
  onToggleSave: (listing: ListingResult) => void;
  onClose: () => void;
}

interface PlotPoint {
  listing: ListingResult;
  xMinutes: number;
  yTotalTHB: number;
  rentTHB: number;
  commuteTHB: number;
  isExactRent: boolean;
  rentSource: string;
  lineKey: TransitLineKey;
  lineColor: string;
  isPareto: boolean;
}

const CHART_W = 760;
const CHART_H = 380;
const PAD = { top: 24, right: 26, bottom: 48, left: 72 };
const INNER_W = CHART_W - PAD.left - PAD.right;
const INNER_H = CHART_H - PAD.top - PAD.bottom;

function niceTickStep(range: number, targetTicks: number): number {
  if (range <= 0) return 1000;
  const rough = range / Math.max(1, targetTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  if (norm <= 1.5) return 1 * mag;
  if (norm <= 3) return 2 * mag;
  if (norm <= 7) return 5 * mag;
  return 10 * mag;
}

export function SweetSpotChartModal({
  open,
  listings,
  isDualMode,
  savedIds,
  onSelectListing,
  onToggleSave,
  onClose,
}: SweetSpotChartModalProps) {
  const { lang, t } = useI18n();
  const [typeTab, setTypeTab] = useState<'all' | 'condo' | 'apartment'>('all');
  const [dualMetric, setDualMetric] = useState<'avg' | 'max'>('avg');
  const [paretoOnly, setParetoOnly] = useState(false);
  const [includeStationMedian, setIncludeStationMedian] = useState(false);
  const [activeLineFilter, setActiveLineFilter] = useState<TransitLineKey | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { points, paretoPoints, lineSummary, insight, xBounds, yBounds } = useMemo(() => {
    const raw: Omit<PlotPoint, 'isPareto'>[] = [];

    for (const item of listings) {
      if (typeTab !== 'all' && item.property_type !== typeTab) continue;
      const lineKey = normalizeLineKey(item.origin_station.line_code);
      if (activeLineFilter && lineKey !== activeLineFilter) continue;

      const exactRent = getListingRentRange(item);
      let rentTHB = 0;
      let isExactRent = false;
      let rentSource = '';

      if (exactRent) {
        rentTHB = exactRent.median;
        isExactRent = true;
        rentSource = exactRent.source;
      } else if (includeStationMedian && item.station_rent_benchmark && item.station_rent_benchmark.median_monthly_thb > 0) {
        rentTHB = item.station_rent_benchmark.median_monthly_thb;
        isExactRent = false;
        rentSource = `เรตรอบสถานี (${item.station_rent_benchmark.source})`;
      } else {
        continue;
      }

      const commuteTHB = item.commute_b
        ? item.combined_monthly_commute_thb ??
          item.cost.monthly_commute_thb + item.commute_b.cost.monthly_commute_thb
        : item.cost.monthly_commute_thb;
      const yTotalTHB = rentTHB + commuteTHB;
      const xMinutes = item.commute_b
        ? dualMetric === 'max'
          ? item.max_one_way_minutes ??
            Math.max(item.cost.one_way_minutes, item.commute_b.cost.one_way_minutes)
          : item.avg_one_way_minutes ??
            Math.round((item.cost.one_way_minutes + item.commute_b.cost.one_way_minutes) / 2)
        : item.cost.one_way_minutes;

      const meta = getLineMeta(lineKey);
      raw.push({
        listing: item,
        xMinutes,
        yTotalTHB,
        rentTHB,
        commuteTHB,
        isExactRent,
        rentSource,
        lineKey,
        lineColor: meta.color,
      });
    }

    // Compute strict 2D Pareto Frontier (minimize xMinutes AND minimize yTotalTHB)
    const sorted = [...raw].sort((a, b) => {
      if (a.xMinutes !== b.xMinutes) return a.xMinutes - b.xMinutes;
      return a.yTotalTHB - b.yTotalTHB;
    });

    const paretoSet = new Set<string>();
    const paretoList: PlotPoint[] = [];
    let bestY = Number.POSITIVE_INFINITY;
    for (const pt of sorted) {
      if (pt.yTotalTHB < bestY) {
        bestY = pt.yTotalTHB;
        paretoSet.add(pt.listing.id);
      }
    }

    const fullPoints: PlotPoint[] = sorted.map((pt) => {
      const isPareto = paretoSet.has(pt.listing.id);
      const complete: PlotPoint = { ...pt, isPareto };
      if (isPareto) paretoList.push(complete);
      return complete;
    });

    // Summarize visible lines for clickable legend
    const lineCounts = new Map<TransitLineKey, number>();
    for (const item of listings) {
      if (typeTab !== 'all' && item.property_type !== typeTab) continue;
      if (!getListingRentRange(item) && !(includeStationMedian && item.station_rent_benchmark)) continue;
      const lk = normalizeLineKey(item.origin_station.line_code);
      lineCounts.set(lk, (lineCounts.get(lk) ?? 0) + 1);
    }
    const lineList = Array.from(lineCounts.entries())
      .map(([key, count]) => ({ key, count, meta: getLineMeta(key) }))
      .sort((a, b) => b.count - a.count);

    // Compute smart trade-off insight along Pareto frontier
    let bestTradeoff: {
      from: PlotPoint;
      to: PlotPoint;
      extraMins: number;
      savingsTHB: number;
      savingsPerMin: number;
    } | null = null;

    if (paretoList.length >= 2) {
      const fastest = paretoList[0];
      for (let i = 1; i < paretoList.length; i++) {
        const cand = paretoList[i];
        const extraMins = cand.xMinutes - fastest.xMinutes;
        const savingsTHB = fastest.yTotalTHB - cand.yTotalTHB;
        if (extraMins >= 2 && savingsTHB >= 1500) {
          const score = savingsTHB / extraMins;
          if (!bestTradeoff || score > bestTradeoff.savingsPerMin) {
            bestTradeoff = {
              from: fastest,
              to: cand,
              extraMins,
              savingsTHB,
              savingsPerMin: Math.round(score),
            };
          }
        }
      }
    }

    // Compute clean axis domains
    const plotted = paretoOnly ? paretoList : fullPoints;
    const xs = plotted.map((p) => p.xMinutes);
    const ys = plotted.map((p) => p.yTotalTHB);
    const minX = xs.length > 0 ? Math.max(0, Math.floor((Math.min(...xs) - 2) / 5) * 5) : 0;
    const maxX = xs.length > 0 ? Math.max(minX + 10, Math.ceil((Math.max(...xs) + 2) / 5) * 5) : 45;

    // Trim extreme top 3% outlier scale visually only if needed? Better: keep real max so no point goes off-chart, just cap nice round top!
    const rawMinY = ys.length > 0 ? Math.min(...ys) : 0;
    const rawMaxY = ys.length > 0 ? Math.max(...ys) : 30000;
    const stepY = niceTickStep(rawMaxY - rawMinY || 10000, 5);
    const minY = Math.max(0, Math.floor((rawMinY - stepY * 0.4) / stepY) * stepY);
    const maxY = Math.max(minY + stepY * 2, Math.ceil((rawMaxY + stepY * 0.3) / stepY) * stepY);

    return {
      points: plotted,
      paretoPoints: paretoList,
      lineSummary: lineList,
      insight: bestTradeoff,
      xBounds: { min: minX, max: maxX },
      yBounds: { min: minY, max: maxY, step: stepY },
    };
  }, [listings, typeTab, dualMetric, paretoOnly, includeStationMedian, activeLineFilter]);

  if (!open) return null;

  const scaleX = (x: number) => {
    const ratio = (x - xBounds.min) / Math.max(1, xBounds.max - xBounds.min);
    return PAD.left + ratio * INNER_W;
  };
  const scaleY = (y: number) => {
    const ratio = (y - yBounds.min) / Math.max(1, yBounds.max - yBounds.min);
    return PAD.top + INNER_H - ratio * INNER_H;
  };

  const xTicks: number[] = [];
  const xStep = xBounds.max - xBounds.min <= 25 ? 5 : 10;
  for (let t = xBounds.min; t <= xBounds.max; t += xStep) {
    xTicks.push(t);
  }
  const yTicks: number[] = [];
  for (let t = yBounds.min; t <= yBounds.max + 1; t += yBounds.step) {
    yTicks.push(t);
  }

  const paretoPath =
    paretoPoints.length >= 2
      ? paretoPoints
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${scaleX(pt.xMinutes).toFixed(1)} ${scaleY(pt.yTotalTHB).toFixed(1)}`)
          .join(' ')
      : '';

  const hovered = hoveredId ? points.find((p) => p.listing.id === hoveredId) ?? null : null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/25">
              <TrendingDown className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                  {t('กราฟจุดคุ้มค่า (Rent vs Commute Sweet-Spot)', 'Rent vs Commute Sweet-Spot Chart')}
                </h2>
                {isDualMode && (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
                    {t('โหมด 2 คน', '2-Person Mode')}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {t('ยิ่งอยู่', 'Points closer to the')}{' '}
                <strong className="text-emerald-700">
                  {t('มุมซ้ายล่าง', 'bottom-left corner')}
                </strong>{' '}
                {t(
                  'ยิ่งเดินทางเร็วและจ่ายรวมต่อเดือนถูก — คลิกจุดบนกราฟเพื่อซูมดูบนแผนที่',
                  'are faster AND cheaper monthly — click any dot to jump to the map'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดกราฟจุดคุ้มค่า"
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter Controls Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 text-xs">
          <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
            {(
              [
                { value: 'all', label: t('ทั้งหมด', 'All') },
                { value: 'condo', label: t('คอนโด', 'Condo') },
                { value: 'apartment', label: t('อพาร์ตเมนต์', 'Apartment') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTypeTab(opt.value)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  typeTab === opt.value
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isDualMode && (
            <div className="inline-flex rounded-xl bg-rose-100/70 p-0.5">
              <button
                type="button"
                onClick={() => setDualMetric('avg')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  dualMetric === 'avg' ? 'bg-white text-rose-700 shadow-2xs' : 'text-rose-700/75'
                }`}
              >
                แกน X: เฉลี่ย 2 คน
              </button>
              <button
                type="button"
                onClick={() => setDualMetric('max')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  dualMetric === 'max' ? 'bg-white text-rose-700 shadow-2xs' : 'text-rose-700/75'
                }`}
              >
                แกน X: คนไกลกว่า
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setParetoOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
              paretoOnly
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            {t(`เฉพาะจุดคุ้มค่า (${paretoPoints.length})`, `Pareto Optimal (${paretoPoints.length})`)}
          </button>

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <input
              type="checkbox"
              checked={includeStationMedian}
              onChange={(e) => setIncludeStationMedian(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            {t('รวมที่พักที่ใช้เรตรอบสถานี', 'Include station median rent estimates')}
          </label>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Auto-Computed Pareto Trade-off Insight Banner */}
          {insight && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 to-teal-50/60 px-4 py-2.5 text-xs">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div className="leading-relaxed text-slate-700">
                  <strong className="text-emerald-900">จุดคุ้มค่าเด่น (Sweet Spot):</strong>{' '}
                  เพิ่มเวลาเดินทางแค่{' '}
                  <strong className="text-indigo-700">+{insight.extraMins} นาที</strong> จาก{' '}
                  <span className="font-semibold text-slate-900">{insight.from.listing.title_th}</span>{' '}
                  ไป{' '}
                  <span className="font-semibold text-slate-900">{insight.to.listing.title_th}</span>{' '}
                  ประหยัดรวม{' '}
                  <strong className="text-emerald-700">
                    ~฿{insight.savingsTHB.toLocaleString()}/เดือน
                  </strong>{' '}
                  <span className="text-slate-500">
                    (~฿{insight.savingsPerMin.toLocaleString()} ต่อทุก 1 นาทีที่เพิ่ม)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectListing(insight.to.listing);
                  onClose();
                }}
                className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700"
              >
                ดู {insight.to.listing.title_th}
              </button>
            </div>
          )}

          {/* Main Interactive SVG Scatter Plot */}
          {points.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <p className="text-sm font-bold text-slate-700">
                ยังไม่มีที่พักที่มีข้อมูลค่าเช่าเพียงพอในตัวกรองนี้
              </p>
              <p className="mt-1 text-xs text-slate-500">
                ลองติ๊ก “รวมที่พักที่ใช้เรตรอบสถานี” ด้านบน หรือขยายเวลาเดินทาง/งบประมาณ
              </p>
            </div>
          ) : (
            <div className="relative rounded-2xl border border-slate-200/80 bg-white p-2 sm:p-3">
              <svg
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                className="h-auto w-full select-none overflow-visible"
                role="img"
                aria-label="กราฟจุดคุ้มค่า เปรียบเทียบเวลาเดินทางกับค่าใช้จ่ายรวมต่อเดือน"
              >
                <defs>
                  <linearGradient id="sweetSpotCorner" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.12" />
                    <stop offset="45%" stopColor="#10b981" stopOpacity="0.02" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Sweet-spot bottom-left subtle highlight */}
                <rect
                  x={PAD.left}
                  y={PAD.top}
                  width={INNER_W}
                  height={INNER_H}
                  rx={10}
                  fill="url(#sweetSpotCorner)"
                />

                {/* Horizontal Grid Lines + Y Labels */}
                {yTicks.map((val) => {
                  const y = scaleY(val);
                  return (
                    <g key={`y-${val}`}>
                      <line
                        x1={PAD.left}
                        x2={PAD.left + INNER_W}
                        y1={y}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={PAD.left - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 text-[11px] font-medium tabular-nums"
                      >
                        ฿{(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k
                      </text>
                    </g>
                  );
                })}

                {/* Vertical Grid Lines + X Labels */}
                {xTicks.map((val) => {
                  const x = scaleX(val);
                  return (
                    <g key={`x-${val}`}>
                      <line
                        x1={x}
                        x2={x}
                        y1={PAD.top}
                        y2={PAD.top + INNER_H}
                        stroke="#e2e8f0"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={x}
                        y={PAD.top + INNER_H + 18}
                        textAnchor="middle"
                        className="fill-slate-500 text-[11px] font-medium tabular-nums"
                      >
                        {val} น.
                      </text>
                    </g>
                  );
                })}

                {/* Axis Titles */}
                <text
                  x={PAD.left + INNER_W / 2}
                  y={CHART_H - 8}
                  textAnchor="middle"
                  className="fill-slate-600 text-[11px] font-bold"
                >
                  {isDualMode
                    ? dualMetric === 'max'
                      ? 'เวลาเดินทางสูงสุด (คนที่ไกลกว่า, นาที/เที่ยว) →'
                      : 'เวลาเดินทางเฉลี่ย 2 คน (นาที/เที่ยว) →'
                    : 'เวลาเดินทางต่อเที่ยว (นาที) →'}
                </text>
                <text
                  x={16}
                  y={PAD.top + INNER_H / 2}
                  textAnchor="middle"
                  transform={`rotate(-90 16 ${PAD.top + INNER_H / 2})`}
                  className="fill-slate-600 text-[11px] font-bold"
                >
                  {isDualMode ? 'ค่าเช่า + เดินทาง 2 คน (บาท/ด.)' : 'ค่าเช่า + ค่าเดินทางรวม (บาท/ด.)'}
                </text>

                {/* Sweet Spot Corner Label */}
                <text
                  x={PAD.left + 10}
                  y={PAD.top + INNER_H - 10}
                  className="fill-emerald-700/75 text-[10px] font-bold"
                >
                  ★ โซนคุ้มค่าที่สุด (เร็ว + ถูก)
                </text>

                {/* Pareto Frontier Dashed Curve */}
                {paretoPath && (
                  <path
                    d={paretoPath}
                    fill="none"
                    stroke="#059669"
                    strokeWidth={2.2}
                    strokeDasharray="6 4"
                    strokeOpacity={0.85}
                  />
                )}

                {/* Regular Points First, Pareto Points On Top */}
                {points
                  .filter((p) => !p.isPareto)
                  .map((pt) => {
                    const cx = scaleX(pt.xMinutes);
                    const cy = scaleY(pt.yTotalTHB);
                    const isHovered = hoveredId === pt.listing.id;
                    const isSaved = savedIds.has(pt.listing.id);
                    return (
                      <circle
                        key={pt.listing.id}
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 7.5 : isSaved ? 5.5 : 4.2}
                        fill={pt.lineColor}
                        fillOpacity={isHovered ? 1 : pt.isExactRent ? 0.68 : 0.38}
                        stroke={isHovered ? '#0f172a' : isSaved ? '#f43f5e' : '#ffffff'}
                        strokeWidth={isHovered ? 2.2 : isSaved ? 2 : 1}
                        className="cursor-pointer transition-all duration-100"
                        onMouseEnter={() => setHoveredId(pt.listing.id)}
                        onMouseLeave={() => setHoveredId((prev) => (prev === pt.listing.id ? null : prev))}
                        onClick={() => {
                          onSelectListing(pt.listing);
                          onClose();
                        }}
                      />
                    );
                  })}

                {points
                  .filter((p) => p.isPareto)
                  .map((pt) => {
                    const cx = scaleX(pt.xMinutes);
                    const cy = scaleY(pt.yTotalTHB);
                    const isHovered = hoveredId === pt.listing.id;
                    return (
                      <g
                        key={pt.listing.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(pt.listing.id)}
                        onMouseLeave={() => setHoveredId((prev) => (prev === pt.listing.id ? null : prev))}
                        onClick={() => {
                          onSelectListing(pt.listing);
                          onClose();
                        }}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHovered ? 12 : 9.5}
                          fill="#10b981"
                          fillOpacity={isHovered ? 0.28 : 0.18}
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHovered ? 7.5 : 6}
                          fill={pt.lineColor}
                          stroke="#ffffff"
                          strokeWidth={2.2}
                        />
                      </g>
                    );
                  })}
              </svg>

              {/* Floating Smart Hover Tooltip */}
              {hovered && (
                <div
                  className="pointer-events-none absolute top-3 right-3 z-10 w-64 rounded-2xl border border-slate-200/95 bg-white/97 p-3 shadow-xl shadow-slate-900/12 backdrop-blur-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-extrabold text-slate-900">
                        {getListingDisplayTitle(hovered.listing, lang)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                        <span
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold"
                          style={{
                            backgroundColor: hovered.lineColor,
                            color: getLineMeta(hovered.lineKey).textOnColor,
                          }}
                        >
                          <TrainFront className="h-2.5 w-2.5" />
                          {getStationShortCode(hovered.listing.origin_station.id)}{' '}
                          {getStationDisplayName(hovered.listing.origin_station, lang)}
                        </span>
                        {hovered.isPareto && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">
                            {t('★ คุ้มค่าสุด', '★ Sweet Spot')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-400">เวลาเดินทาง</div>
                      <div className="font-bold text-slate-800">
                        {hovered.listing.commute_b
                          ? `A ${hovered.listing.cost.one_way_minutes}น. · B ${hovered.listing.commute_b.cost.one_way_minutes}น.`
                          : `${hovered.xMinutes} นาที/เที่ยว`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">รวมต่อเดือน</div>
                      <div className="font-extrabold text-indigo-700">
                        ฿{hovered.yTotalTHB.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      เช่า ฿{hovered.rentTHB.toLocaleString()} + เดินทาง ฿
                      {hovered.commuteTHB.toLocaleString()}
                    </span>
                    <span className="font-semibold text-indigo-600">คลิกดูบนแผนที่ →</span>
                  </div>
                </div>
              )}

              {/* Clickable Line Color Legend */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <span className="text-[10px] font-bold text-slate-400">
                  สีจุดตามสายรถไฟฟ้า ({points.length.toLocaleString()} แห่ง):
                </span>
                {activeLineFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveLineFilter(null)}
                    className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300"
                  >
                    แสดงทุกสาย ✕
                  </button>
                )}
                {lineSummary.map(({ key, count, meta }) => {
                  const active = activeLineFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveLineFilter((prev) => (prev === key ? null : key))}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        active
                          ? 'ring-2 ring-slate-900/20'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                      style={
                        active
                          ? { backgroundColor: meta.color, color: meta.textOnColor }
                          : undefined
                      }
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: active ? '#ffffff' : meta.color }}
                      />
                      {lang === 'en' ? meta.shortLabelEN : meta.shortLabelTH} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Pareto Sweet-Spot Quick Cards */}
          {paretoPoints.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  ตัวเลือกบนเส้นคุ้มค่าที่สุด (Pareto Frontier · {paretoPoints.length} แห่ง)
                </h3>
                <span className="text-[11px] text-slate-400">
                  เรียงจากเร็วสุด → ประหยัดรวมต่อเดือนที่สุด
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {paretoPoints.slice(0, 6).map((pt) => {
                  const isSaved = savedIds.has(pt.listing.id);
                  const lineMeta = getLineMeta(pt.lineKey);
                  const stCode = getStationShortCode(pt.listing.origin_station.id);
                  return (
                    <div
                      key={pt.listing.id}
                      onMouseEnter={() => setHoveredId(pt.listing.id)}
                      onMouseLeave={() => setHoveredId((prev) => (prev === pt.listing.id ? null : prev))}
                      onClick={() => {
                        onSelectListing(pt.listing);
                        onClose();
                      }}
                      className="flex cursor-pointer flex-col justify-between rounded-2xl border border-emerald-200/75 bg-emerald-50/30 p-3 transition hover:border-emerald-400 hover:bg-white hover:shadow-sm"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900">
                              {pt.listing.title_th}
                            </div>
                            <div className="mt-1 flex items-center gap-1 text-[10px]">
                              <span
                                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold"
                                style={{
                                  backgroundColor: lineMeta.color,
                                  color: lineMeta.textOnColor,
                                }}
                              >
                                {stCode} {pt.listing.origin_station.name_th}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSave(pt.listing);
                            }}
                            aria-label="บันทึกที่พัก"
                            className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500"
                          >
                            <Heart
                              className={`h-3.5 w-3.5 ${
                                isSaved ? 'fill-rose-500 text-rose-500' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-emerald-100/80 pt-2 text-[11px] tabular-nums">
                        <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                          <Clock className="h-3 w-3 text-emerald-600" />
                          {pt.listing.commute_b
                            ? `A ${pt.listing.cost.one_way_minutes} · B ${pt.listing.commute_b.cost.one_way_minutes} น.`
                            : `${pt.xMinutes} นาที`}
                        </span>
                        <span className="font-extrabold text-indigo-700">
                          ฿{pt.yTotalTHB.toLocaleString()}/ด.
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          เช่า ฿{pt.rentTHB.toLocaleString()} + เดินทาง ฿{pt.commuteTHB.toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-600">
                          <MapPin className="h-2.5 w-2.5" />
                          ดูแผนที่
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
