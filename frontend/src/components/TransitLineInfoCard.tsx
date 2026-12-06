import { useMemo } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Clock,
  Filter,
  Maximize2,
  Ticket,
  TrainFront,
  X,
} from 'lucide-react';
import type { ListingResult, ReachableStation, Station } from '../types/commute';
import { getStationDisplayName, useI18n } from '../utils/i18n';
import {
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  sortStationsAlongLine,
  type TransitLineKey,
} from '../utils/transitLines';

interface TransitLineInfoCardProps {
  lineKey: TransitLineKey;
  allStations: Station[];
  reachableStations: ReachableStation[];
  allListings: ListingResult[];
  selectedStationId: string | null;
  filterOnly: boolean;
  onToggleFilterOnly: () => void;
  onZoomToLine: () => void;
  onSelectStation: (station: Station) => void;
  onClose: () => void;
}

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? Math.round((s[mid - 1] + s[mid]) / 2) : s[mid];
}

export function TransitLineInfoCard({
  lineKey,
  allStations,
  reachableStations,
  allListings,
  selectedStationId,
  filterOnly,
  onToggleFilterOnly,
  onZoomToLine,
  onSelectStation,
  onClose,
}: TransitLineInfoCardProps) {
  const { lang, t } = useI18n();
  const meta = getLineMeta(lineKey);

  const lineStations = useMemo(() => {
    const matched = allStations.filter((st) => normalizeLineKey(st.line_code) === lineKey);
    // Include shared trunk hub stations where appropriate for complete line context
    const hubExtras: Partial<Record<TransitLineKey, string>> = {
      BTS_SIL: 'BTS_CEN',
      MRT_PP: 'MRT_BL10',
      SRT_LR: 'SRT_RN01',
    };
    const extraId = hubExtras[lineKey];
    if (extraId && !matched.some((s) => s.id === extraId)) {
      const hub = allStations.find((s) => s.id === extraId);
      if (hub) matched.push(hub);
    }
    return sortStationsAlongLine(matched, lineKey);
  }, [allStations, lineKey]);

  const reachableById = useMemo(() => {
    const map = new Map<string, ReachableStation>();
    for (const rs of reachableStations) {
      map.set(rs.station.id, rs);
    }
    return map;
  }, [reachableStations]);

  const stats = useMemo(() => {
    let reachableCount = 0;
    const condoMeds: number[] = [];
    const aptMeds: number[] = [];

    for (const st of lineStations) {
      const rs = reachableById.get(st.id);
      if (rs) {
        reachableCount++;
        const sp = rs.station_portal_prices;
        if (sp?.condo && sp.condo.median_monthly_thb > 0) {
          condoMeds.push(sp.condo.median_monthly_thb);
        }
        if (sp?.apartment && sp.apartment.median_monthly_thb > 0) {
          aptMeds.push(sp.apartment.median_monthly_thb);
        }
      }
    }

    const lineListingCount = allListings.filter(
      (item) => normalizeLineKey(item.origin_station.line_code) === lineKey
    ).length;

    return {
      reachableCount,
      lineListingCount,
      condoMedian: medianOf(condoMeds),
      aptMedian: medianOf(aptMeds),
    };
  }, [lineStations, reachableById, allListings, lineKey]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-12 left-3 z-[465] flex max-h-[min(540px,calc(100%-135px))] w-[332px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/97 shadow-2xl shadow-slate-900/18 backdrop-blur-md"
    >
      {/* Colored Official Transit Line Header */}
      <div
        className="relative px-4 py-3.5"
        style={{
          background: `linear-gradient(135deg, ${meta.color}, ${meta.color}dd)`,
          color: meta.textOnColor,
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 rounded-full bg-black/15 px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs">
              <TrainFront className="h-3 w-3" />
              <span>{lang === 'en' ? meta.systemTypeEN : meta.systemTypeTH}</span>
            </div>
            <h3 className="mt-1.5 text-[15px] font-extrabold leading-tight tracking-tight">
              {lang === 'en' ? meta.nameEN : meta.nameTH}
            </h3>
            <p className="mt-0.5 text-[11px] opacity-90">
              {lang === 'en' ? meta.nameTH : meta.nameEN}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดข้อมูลสายรถไฟฟ้า', 'Close transit line details')}
            className="shrink-0 rounded-full bg-black/15 p-1.5 transition hover:bg-black/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-black/15 px-2.5 py-1.5 text-[11px] font-medium">
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 opacity-85" />
          <span className="truncate">{lang === 'en' ? meta.terminalsEN : meta.terminalsTH}</span>
        </div>
      </div>

      {/* Action Buttons Row (Google Maps style quick actions) */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onToggleFilterOnly}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
            filterOnly
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700'
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          {filterOnly ? t('กำลังกรองสายนี้ ✓', 'Filtering line ✓') : t('เฉพาะที่พักสายนี้', 'Only this line')}
        </button>
        <button
          type="button"
          onClick={onZoomToLine}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          {t('ซูมดูทั้งสาย', 'Zoom full line')}
        </button>
      </div>

      {/* Scrollable Body: Facts + Rent Benchmarks + Interactive Station Timeline */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {/* 2x2 Official + Live Facts Grid */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <TrainFront className="h-3 w-3" />
              {t('สถานีทั้งหมด', 'Total stations')}
            </div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {lineStations.length} {t('สถานี', 'stops')}{' '}
              <span className="text-[10px] font-semibold text-emerald-600">
                ({t('ถึงทัน', 'reachable')} {stats.reachableCount})
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Ticket className="h-3 w-3" />
              {t('อัตราค่าโดยสาร', 'Fare range')}
            </div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {lang === 'en' ? meta.fareRangeEN : meta.fareRangeTH}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Clock className="h-3 w-3" />
              {t('เวลาให้บริการ', 'Operating hours')}
            </div>
            <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
              {meta.operatingHours}{lang === 'th' ? ' น.' : ''}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Building2 className="h-3 w-3" />
              {t('ที่พักบนสายนี้ในผลลัพธ์', 'Matching places')}
            </div>
            <div className="mt-0.5 font-bold text-indigo-700 tabular-nums">
              {stats.lineListingCount.toLocaleString()} {t('แห่ง', 'places')}
            </div>
          </div>
        </div>

        {/* Live Average Real Market Rents Along Reachable Stations */}
        {(stats.condoMedian > 0 || stats.aptMedian > 0) && (
          <div className="rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-2 text-[11px]">
            <div className="text-[10px] font-semibold text-teal-800">
              {t('ค่าเช่ากลางตามสถานีที่ถึงทันเวลาบนสายนี้', 'Median monthly rent along reachable stations')}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              {stats.condoMedian > 0 && (
                <span className="text-slate-700">
                  {t('คอนโด', 'Condo')}{' '}
                  <strong className="text-sky-800">
                    ~฿{stats.condoMedian.toLocaleString()}{t('/ด.', '/mo')}
                  </strong>
                </span>
              )}
              {stats.aptMedian > 0 && (
                <span className="text-slate-700">
                  {t('อพาร์ตเมนต์', 'Apartment')}{' '}
                  <strong className="text-teal-800">
                    ~฿{stats.aptMedian.toLocaleString()}{t('/ด.', '/mo')}
                  </strong>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Key Interchanges */}
        {(lang === 'en' ? meta.interchangesEN : meta.interchangesTH).length > 0 && (
          <div>
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t('จุดเชื่อมต่อสำคัญ', 'Key interchanges')}
            </div>
            <div className="flex flex-wrap gap-1">
              {(lang === 'en' ? meta.interchangesEN : meta.interchangesTH).map((ic) => (
                <span
                  key={ic}
                  className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600"
                >
                  {ic}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Interactive Vertical Rail Line Station List */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t(`รายชื่อสถานีตามเส้นทาง (${lineStations.length})`, `Stations along line (${lineStations.length})`)}
            </span>
            <span className="text-[10px] text-indigo-600">
              {t('คลิกเพื่อตั้งเป็นจุดหมาย', 'Click to set office')}
            </span>
          </div>

          <div className="relative space-y-0.5 pl-4">
            {/* Vertical colored rail line track */}
            <div
              className="pointer-events-none absolute bottom-3 left-[6px] top-3 w-[3px] rounded-full opacity-75"
              style={{ backgroundColor: meta.color }}
            />

            {lineStations.map((st) => {
              const code = getStationShortCode(st.id);
              const rs = reachableById.get(st.id);
              const isPicked = st.id === selectedStationId;

              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectStation(st)}
                  className={`group relative flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                    isPicked
                      ? 'bg-indigo-50 ring-1 ring-indigo-300'
                      : 'hover:bg-slate-100/80'
                  }`}
                >
                  {/* Station node dot on the vertical rail */}
                  <span
                    className="absolute -left-[13px] h-2.5 w-2.5 rounded-full border-2 bg-white transition group-hover:scale-125"
                    style={{
                      borderColor: meta.color,
                      backgroundColor: isPicked ? meta.color : '#ffffff',
                    }}
                  />

                  <span
                    className="inline-flex min-w-[34px] shrink-0 items-center justify-center rounded px-1 py-0.2 font-mono text-[10px] font-bold"
                    style={{
                      backgroundColor: meta.color,
                      color: meta.textOnColor,
                    }}
                  >
                    {code}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-800 group-hover:text-indigo-700">
                      {getStationDisplayName(st, lang)}
                    </div>
                  </div>

                  {rs && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        rs.zone_color === 'green'
                          ? 'bg-emerald-50 text-emerald-700'
                          : rs.zone_color === 'yellow'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-orange-50 text-orange-700'
                      }`}
                    >
                      {rs.commute_minutes} {t('น.', 'm')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
