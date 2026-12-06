import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  Clock,
  Footprints,
  Search,
  ShoppingBag,
  Sparkles,
  TrainFront,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ListingResult, ReachableStation, Station } from '../types/commute';
import { getStationDisplayName, pickText, useI18n } from '../utils/i18n';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

interface NeighborhoodRankingModalProps {
  open: boolean;
  listings: ListingResult[];
  reachableStations: ReachableStation[];
  isDualMode: boolean;
  officeALabel: string;
  officeBLabel: string;
  onSelectStationArea: (station: Station) => void;
  onClose: () => void;
}

type AreaSortKey = 'value' | 'fastest' | 'rent' | 'walk' | 'count';

interface StationAreaStat {
  station: Station;
  listingCount: number;
  condoCount: number;
  aptCount: number;
  medianCommuteMins: number;
  medianCommuteAMins: number;
  medianCommuteBMins: number;
  medianCommuteCostTHB: number;
  medianRentTHB: number;
  rentIsStationBenchmark: boolean;
  medianTotalTHB: number;
  minTotalTHB: number;
  avgWalkScore: number;
  nearestMallNameTH: string;
  nearestMallNameEN: string;
  nearestMallM: number;
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function timeBadgeStyle(mins: number): string {
  if (mins <= 20) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (mins <= 35) return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-orange-50 text-orange-700 border-orange-200';
}

export function NeighborhoodRankingModal({
  open,
  listings,
  reachableStations,
  isDualMode,
  officeALabel,
  officeBLabel,
  onSelectStationArea,
  onClose,
}: NeighborhoodRankingModalProps) {
  const { lang, t } = useI18n();
  const [sortBy, setSortBy] = useState<AreaSortKey>('value');
  const [filterText, setFilterText] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    closeButtonRef.current?.focus();
    return () => {
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus();
    };
  }, [open]);

  const reachableById = useMemo(() => {
    const map = new Map<string, ReachableStation>();
    for (const rs of reachableStations) {
      map.set(rs.station.id, rs);
    }
    return map;
  }, [reachableStations]);

  const areas = useMemo<StationAreaStat[]>(() => {
    const groups = new Map<string, ListingResult[]>();
    for (const item of listings) {
      const sid = item.origin_station?.id;
      if (!sid) continue;
      const bucket = groups.get(sid);
      if (bucket) {
        bucket.push(item);
      } else {
        groups.set(sid, [item]);
      }
    }

    const result: StationAreaStat[] = [];
    for (const [sid, group] of groups.entries()) {
      const station = group[0].origin_station;
      let condoCount = 0;
      let aptCount = 0;
      const effMins: number[] = [];
      const aMins: number[] = [];
      const bMins: number[] = [];
      const commuteCosts: number[] = [];
      const buildingRents: number[] = [];
      const buildingTotals: number[] = [];
      const walkScores: number[] = [];
      let nearestMallM = Infinity;
      let nearestMallNameTH = '';
      let nearestMallNameEN = '';

      for (const item of group) {
        if (item.property_type === 'condo') condoCount += 1;
        else aptCount += 1;

        const mA = item.cost.one_way_minutes;
        const mB = item.commute_b ? item.commute_b.cost.one_way_minutes : 0;
        const mEff = item.commute_b ? Math.max(mA, mB) : mA;
        effMins.push(mEff);
        aMins.push(mA);
        if (item.commute_b) bMins.push(mB);

        const cCost = item.commute_b
          ? item.combined_monthly_commute_thb ??
            item.cost.monthly_commute_thb + item.commute_b.cost.monthly_commute_thb
          : item.cost.monthly_commute_thb;
        commuteCosts.push(cCost);

        const rent =
          item.monthly_rent_thb > 0
            ? item.monthly_rent_thb
            : item.estimated_rent_thb && item.estimated_rent_thb > 0
              ? item.estimated_rent_thb
              : 0;
        if (rent > 0) {
          buildingRents.push(rent);
          buildingTotals.push(rent + cCost);
        }

        if (item.amenities && item.amenities.score > 0) {
          walkScores.push(item.amenities.score);
        }
        if (item.amenities?.mall_m && item.amenities.mall_m < nearestMallM) {
          nearestMallM = item.amenities.mall_m;
          nearestMallNameTH = item.amenities.mall_th || '';
          nearestMallNameEN = item.amenities.mall_en || '';
        }
      }

      const medianCommuteMins = medianOf(effMins);
      const medianCommuteAMins = medianOf(aMins);
      const medianCommuteBMins = medianOf(bMins);
      const medianCommuteCostTHB = medianOf(commuteCosts);

      let medianRentTHB = medianOf(buildingRents);
      let rentIsStationBenchmark = false;
      if (medianRentTHB === 0) {
        const rs = reachableById.get(sid);
        const portal = rs?.station_portal_prices;
        const bench =
          condoCount >= aptCount
            ? portal?.condo?.median_monthly_thb || portal?.apartment?.median_monthly_thb || 0
            : portal?.apartment?.median_monthly_thb || portal?.condo?.median_monthly_thb || 0;
        if (bench > 0) {
          medianRentTHB = bench;
          rentIsStationBenchmark = true;
        }
      }

      const medianTotalTHB =
        buildingTotals.length > 0
          ? medianOf(buildingTotals)
          : medianRentTHB > 0
            ? medianRentTHB + medianCommuteCostTHB
            : 0;
      const minTotalTHB =
        buildingTotals.length > 0 ? Math.min(...buildingTotals) : medianTotalTHB;
      const avgWalkScore =
        walkScores.length > 0
          ? Math.round(walkScores.reduce((acc, s) => acc + s, 0) / walkScores.length)
          : 0;

      result.push({
        station,
        listingCount: group.length,
        condoCount,
        aptCount,
        medianCommuteMins,
        medianCommuteAMins,
        medianCommuteBMins,
        medianCommuteCostTHB,
        medianRentTHB,
        rentIsStationBenchmark,
        medianTotalTHB,
        minTotalTHB,
        avgWalkScore,
        nearestMallNameTH,
        nearestMallNameEN,
        nearestMallM: Number.isFinite(nearestMallM) ? nearestMallM : 0,
      });
    }

    return result;
  }, [listings, reachableById]);

  const highlights = useMemo(() => {
    if (areas.length === 0) return null;
    const withTotal = areas.filter((a) => a.medianTotalTHB > 0);
    const bestValue =
      withTotal.length > 0
        ? [...withTotal].sort(
            (a, b) =>
              a.medianTotalTHB - b.medianTotalTHB ||
              a.medianCommuteMins - b.medianCommuteMins
          )[0]
        : null;
    const fastest = [...areas].sort(
      (a, b) =>
        a.medianCommuteMins - b.medianCommuteMins ||
        a.medianCommuteCostTHB - b.medianCommuteCostTHB
    )[0];
    const withWalk = areas.filter((a) => a.avgWalkScore > 0);
    const bestWalk =
      withWalk.length > 0
        ? [...withWalk].sort(
            (a, b) =>
              b.avgWalkScore - a.avgWalkScore ||
              a.medianCommuteMins - b.medianCommuteMins
          )[0]
        : null;
    return { bestValue, fastest, bestWalk };
  }, [areas]);

  const filteredAndSorted = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    const list = needle
      ? areas.filter((a) => {
          const meta = getLineMeta(a.station.line_code);
          const code = getStationShortCode(a.station.id);
          return (
            a.station.name_th.toLowerCase().includes(needle) ||
            a.station.name_en.toLowerCase().includes(needle) ||
            code.toLowerCase().includes(needle) ||
            meta.shortLabelTH.toLowerCase().includes(needle) ||
            meta.shortLabelEN.toLowerCase().includes(needle)
          );
        })
      : [...areas];

    list.sort((a, b) => {
      if (sortBy === 'value') {
        if (a.medianTotalTHB !== b.medianTotalTHB) {
          if (a.medianTotalTHB > 0 && b.medianTotalTHB === 0) return -1;
          if (b.medianTotalTHB > 0 && a.medianTotalTHB === 0) return 1;
          return a.medianTotalTHB - b.medianTotalTHB;
        }
        return a.medianCommuteMins - b.medianCommuteMins;
      }
      if (sortBy === 'fastest') {
        if (a.medianCommuteMins !== b.medianCommuteMins) {
          return a.medianCommuteMins - b.medianCommuteMins;
        }
        return a.medianCommuteCostTHB - b.medianCommuteCostTHB;
      }
      if (sortBy === 'rent') {
        if (a.medianRentTHB !== b.medianRentTHB) {
          if (a.medianRentTHB > 0 && b.medianRentTHB === 0) return -1;
          if (b.medianRentTHB > 0 && a.medianRentTHB === 0) return 1;
          return a.medianRentTHB - b.medianRentTHB;
        }
        return a.medianCommuteMins - b.medianCommuteMins;
      }
      if (sortBy === 'walk') {
        if (a.avgWalkScore !== b.avgWalkScore) {
          return b.avgWalkScore - a.avgWalkScore;
        }
        return a.medianCommuteMins - b.medianCommuteMins;
      }
      // count
      if (a.listingCount !== b.listingCount) {
        return b.listingCount - a.listingCount;
      }
      return a.medianCommuteMins - b.medianCommuteMins;
    });

    return list;
  }, [areas, filterText, sortBy]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="neighborhood-ranking-title"
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        {/* Header */}
        <header className="border-b border-slate-200 px-4 py-3.5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="neighborhood-ranking-title"
                  className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg"
                >
                  <BarChart3 className="h-5 w-5 text-indigo-600" />
                  {t('เทียบย่าน / สถานีไหนคุ้มสุด?', 'Neighborhood & Station Ranking')}
                </h2>
                {isDualMode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">
                    <Users className="h-3 w-3" />
                    {t('โหมด 2 คน', '2-Person Mode')}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {isDualMode
                  ? t(
                      `สรุป ${areas.length} สถานี (${listings.length.toLocaleString()} ที่พัก) ระหว่าง ${officeALabel} + ${officeBLabel} — กดที่ย่านเพื่อกรองดูตึกทั้งหมด`,
                      `Aggregating ${areas.length} stations (${listings.length.toLocaleString()} places) between ${officeALabel} + ${officeBLabel} — click any area to filter`
                    )
                  : t(
                      `สรุป ${areas.length} สถานี (${listings.length.toLocaleString()} ที่พัก) รอบปลายทาง ${officeALabel} — กดที่ย่านเพื่อกรองดูตึกทั้งหมด`,
                      `Aggregating ${areas.length} stations (${listings.length.toLocaleString()} places) for ${officeALabel} — click any area to filter`
                    )}
              </p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label={t('ปิดหน้าต่างเทียบย่าน', 'Close neighborhood ranking')}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Sort Tabs + Quick Search */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { key: 'value', label: t('คุ้มค่าสุด', 'Best Value') },
                  {
                    key: 'fastest',
                    label: isDualMode ? t('สมดุล 2 คน', 'Best 2P') : t('เร็วสุด', 'Fastest'),
                  },
                  { key: 'rent', label: t('เช่าถูกสุด', 'Lowest Rent') },
                  { key: 'walk', label: t('ทำเลดีสุด', 'Walk Score') },
                  { key: 'count', label: t('ตัวเลือกเยอะ', 'Most Places') },
                ] as const
              ).map((tab) => {
                const active = sortBy === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSortBy(tab.key)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder={t('ค้นหาชื่อสถานี หรือสาย...', 'Filter station or line...')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  aria-label={t('ล้างคำค้นหา', 'Clear filter')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {areas.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {t('ยังไม่มีข้อมูลย่านตามเงื่อนไขปัจจุบัน', 'No neighborhood data for current filters')}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top 3 Quick-Pick Insight Cards */}
              {highlights && (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {highlights.bestValue && (
                    <button
                      type="button"
                      onClick={() => onSelectStationArea(highlights.bestValue!.station)}
                      className="group flex flex-col rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 to-white p-3 text-left transition hover:border-emerald-400 hover:shadow-sm"
                    >
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
                        <Award className="h-3.5 w-3.5" />
                        {t('ย่านคุ้มค่าที่สุด (ค่ากลางต่ำสุด)', 'Best Value Area')}
                      </span>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-extrabold text-slate-900">
                          {getStationDisplayName(highlights.bestValue.station, lang)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600 transition group-hover:translate-x-0.5" />
                      </div>
                      <span className="mt-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                        {t('รวม ~฿', 'Total ~฿')}
                        {highlights.bestValue.medianTotalTHB.toLocaleString()}
                        {t('/ด.', '/mo')} · {highlights.bestValue.medianCommuteMins}{' '}
                        {t('น.', 'min')}
                      </span>
                    </button>
                  )}

                  {highlights.fastest && (
                    <button
                      type="button"
                      onClick={() => onSelectStationArea(highlights.fastest.station)}
                      className="group flex flex-col rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 to-white p-3 text-left transition hover:border-indigo-400 hover:shadow-sm"
                    >
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-indigo-700">
                        <Clock className="h-3.5 w-3.5" />
                        {isDualMode
                          ? t('ย่านสมดุล 2 คนดีสุด', 'Best 2-Person Midpoint')
                          : t('ย่านเดินทางเร็วสุด', 'Fastest Commute Area')}
                      </span>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-extrabold text-slate-900">
                          {getStationDisplayName(highlights.fastest.station, lang)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-indigo-600 transition group-hover:translate-x-0.5" />
                      </div>
                      <span className="mt-0.5 text-[11px] font-semibold text-indigo-800 tabular-nums">
                        {isDualMode
                          ? `A ${highlights.fastest.medianCommuteAMins}${t('น.', 'm')} · B ${highlights.fastest.medianCommuteBMins}${t('น.', 'm')}`
                          : `${highlights.fastest.medianCommuteMins} ${t('นาที/เที่ยว', 'min/trip')}`}{' '}
                        · {highlights.fastest.listingCount} {t('ตึก', 'places')}
                      </span>
                    </button>
                  )}

                  {highlights.bestWalk && (
                    <button
                      type="button"
                      onClick={() => onSelectStationArea(highlights.bestWalk!.station)}
                      className="group flex flex-col rounded-2xl border border-teal-200/90 bg-gradient-to-br from-teal-50/90 to-white p-3 text-left transition hover:border-teal-400 hover:shadow-sm"
                    >
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-teal-700">
                        <Sparkles className="h-3.5 w-3.5" />
                        {t('ย่านทำเลน่าเดินสุด (OSM)', 'Highest Walk Score')}
                      </span>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-extrabold text-slate-900">
                          {getStationDisplayName(highlights.bestWalk.station, lang)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-teal-600 transition group-hover:translate-x-0.5" />
                      </div>
                      <span className="mt-0.5 text-[11px] font-semibold text-teal-800 tabular-nums">
                        {t('คะแนนทำเลเฉลี่ย', 'Avg walk score')}{' '}
                        {highlights.bestWalk.avgWalkScore}/100 ·{' '}
                        {highlights.bestWalk.listingCount} {t('ตึก', 'places')}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Ranked Station List */}
              <div className="space-y-2">
                {filteredAndSorted.map((area, idx) => {
                  const meta = getLineMeta(area.station.line_code);
                  const code = getStationShortCode(area.station.id);
                  const stationLabel = getStationDisplayName(area.station, lang);
                  const mallLabel = pickText(
                    lang,
                    area.nearestMallNameTH,
                    area.nearestMallNameEN
                  );

                  return (
                    <button
                      key={area.station.id}
                      type="button"
                      onClick={() => onSelectStationArea(area.station)}
                      className="group flex w-full flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50/25 hover:shadow-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      {/* Left: Rank + Station Identity */}
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 inline-grid h-7 w-7 shrink-0 place-items-center rounded-xl text-xs font-extrabold tabular-nums ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                              : idx === 1
                                ? 'bg-slate-200 text-slate-800'
                                : idx === 2
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {idx + 1}
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                              style={{
                                backgroundColor: meta.color,
                                color: meta.textOnColor,
                              }}
                            >
                              {code}
                            </span>
                            <span className="truncate text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                              {stationLabel}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {lang === 'en' ? meta.shortLabelEN : meta.shortLabelTH}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3 w-3 text-slate-400" />
                              <strong className="text-slate-700">{area.listingCount}</strong>{' '}
                              {t('ที่พัก', 'places')}
                              {area.condoCount > 0 && area.aptCount > 0 && (
                                <span className="text-[10px] text-slate-400">
                                  ({area.condoCount} {t('คอนโด', 'condo')} · {area.aptCount}{' '}
                                  {t('หอ', 'apt')})
                                </span>
                              )}
                            </span>

                            {area.avgWalkScore > 0 && (
                              <span
                                className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                  area.avgWalkScore >= 75
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : area.avgWalkScore >= 55
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <Footprints className="h-2.5 w-2.5" />
                                {t('ทำเล', 'Walk')} {area.avgWalkScore}
                              </span>
                            )}

                            {area.nearestMallM > 0 && area.nearestMallM <= 1200 && mallLabel && (
                              <span className="hidden items-center gap-0.5 text-[10.5px] text-slate-500 sm:inline-flex">
                                <ShoppingBag className="h-2.5 w-2.5 text-violet-500" />
                                <span className="max-w-[140px] truncate">{mallLabel}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Key Numeric Metrics */}
                      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-3">
                        {/* Commute Time */}
                        <div
                          className={`rounded-xl border px-2.5 py-1 text-center tabular-nums ${timeBadgeStyle(area.medianCommuteMins)}`}
                        >
                          <div className="text-xs font-extrabold">
                            {isDualMode
                              ? `A ${area.medianCommuteAMins}${t('น.', 'm')} · B ${area.medianCommuteBMins}${t('น.', 'm')}`
                              : `${area.medianCommuteMins} ${t('นาที', 'min')}`}
                          </div>
                          <div className="text-[10px] opacity-80">
                            <TrainFront className="mr-0.5 inline h-2.5 w-2.5" />
                            ฿{area.medianCommuteCostTHB.toLocaleString()}
                            {t('/ด.', '/mo')}
                          </div>
                        </div>

                        {/* Median Rent & Total */}
                        <div className="min-w-[122px] rounded-xl bg-slate-50 px-2.5 py-1 text-right tabular-nums">
                          {area.medianTotalTHB > 0 ? (
                            <>
                              <div className="text-[10px] text-slate-500">
                                <Wallet className="mr-0.5 inline h-2.5 w-2.5 text-teal-600" />
                                {area.rentIsStationBenchmark
                                  ? t('เช่าย่าน + เดินทาง', 'Area + commute')
                                  : t('กลาง เช่า + เดินทาง', 'Med. total/mo')}
                              </div>
                              <div className="text-xs font-extrabold text-slate-900">
                                ~฿{area.medianTotalTHB.toLocaleString()}
                                <span className="text-[10px] font-medium text-slate-500">
                                  {t('/ด.', '/mo')}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {t('เช่ากลาง', 'Rent')} ฿{area.medianRentTHB.toLocaleString()}
                              </div>
                            </>
                          ) : (
                            <div className="py-1 text-[11px] text-slate-400">
                              {t('ยังไม่มีเรตราคา', 'No rent data')}
                            </div>
                          )}
                        </div>

                        <ArrowRight className="hidden h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-600 sm:block" />
                      </div>
                    </button>
                  );
                })}

                {filteredAndSorted.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-500">
                    {t(
                      `ไม่พบสถานีที่ตรงกับ "${filterText}"`,
                      `No stations match "${filterText}"`
                    )}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
