import { useEffect, useRef, useState } from 'react';
import {
  Bike,
  Check,
  Clock,
  ExternalLink,
  Footprints,
  Link2,
  MapPin,
  MessageSquarePlus,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  TrainFront,
  X,
} from 'lucide-react';
import {
  OPERATOR_LABEL,
  type ListingResult,
  type SortMode,
  type ZoneColor,
} from '../types/commute';
import { buildGoogleMapsUrl, getRealPriceLinks } from '../utils/externalLinks';
import { formatRentSnapshotDate, getListingRentRange } from '../utils/rentPricing';
import { SHARED_SEARCH_QUERY_LIMIT } from '../utils/sharedSearch';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

interface ActiveFilterTag {
  key: string;
  label: string;
  onRemove: () => void;
}

interface ListingDrawerProps {
  listings: ListingResult[];
  totalListingsCount: number;
  sortMode: SortMode;
  onChangeSortMode: (mode: SortMode) => void;
  query: string;
  onQueryChange: (value: string) => void;
  onShare: () => void;
  shareStatus: 'idle' | 'copied' | 'failed';
  selectedListingId: string | null;
  onSelectListing: (listing: ListingResult) => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onClearCompare: () => void;
  onOpenCompare: () => void;
  onOpenReportPrice: (listing: ListingResult) => void;
  activeFilterTags?: ActiveFilterTag[];
  loading: boolean;
  searchFailed: boolean;
}

const ZONE_BADGE: Record<ZoneColor, string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  yellow: 'bg-amber-50 text-amber-700 border-amber-200/80',
  orange: 'bg-orange-50 text-orange-700 border-orange-200/80',
  red: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

const PAGE_SIZE = 40;

export function ListingDrawer({
  listings,
  totalListingsCount,
  sortMode,
  onChangeSortMode,
  query,
  onQueryChange,
  onShare,
  shareStatus,
  selectedListingId,
  onSelectListing,
  compareIds,
  onToggleCompare,
  onClearCompare,
  onOpenCompare,
  onOpenReportPrice,
  activeFilterTags = [],
  loading,
  searchFailed,
}: ListingDrawerProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [listings]);

  // Smoothly expand & scroll to a listing when selected via map pin click
  useEffect(() => {
    if (!selectedListingId) return;
    const idx = listings.findIndex((item) => item.id === selectedListingId);
    if (idx < 0) return;
    if (idx >= visibleCount) {
      setVisibleCount(idx + PAGE_SIZE);
    }
    const timer = window.setTimeout(() => {
      const el = cardRefs.current[selectedListingId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedListingId, listings, visibleCount]);

  const visibleItems = listings.slice(0, visibleCount);
  const hasMoreMatches = !loading && !searchFailed && totalListingsCount > listings.length;

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200/80 bg-slate-50/70 lg:w-[396px] lg:shrink-0">
      {/* Clean Header & Sort Bar */}
      <div className="border-b border-slate-200/80 bg-white px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">ที่พักที่ตรงเงื่อนไข</h2>
            {!loading && !searchFailed && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold tabular-nums text-indigo-700">
                {totalListingsCount.toLocaleString()}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onShare}
            aria-label="คัดลอกลิงก์การค้นหา"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {shareStatus === 'copied' ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Link2 aria-hidden="true" className="h-3.5 w-3.5" />}
            {shareStatus === 'copied' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
          </button>
        </div>
        <div role="status" className={shareStatus === 'failed' ? 'mt-1 text-[11px] text-rose-700' : 'sr-only'}>
          {shareStatus === 'copied' && 'คัดลอกลิงก์การค้นหาแล้ว'}
          {shareStatus === 'failed' && 'คัดลอกลิงก์ไม่ได้ ลองคัดลอกจากแถบที่อยู่'}
        </div>

        {/* 3-Tab Segmented Sort */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onChangeSortMode('time')}
            aria-pressed={sortMode === 'time'}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
              sortMode === 'time'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เร็วสุด
          </button>
          <button
            type="button"
            onClick={() => onChangeSortMode('commute_cost')}
            aria-pressed={sortMode === 'commute_cost'}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
              sortMode === 'commute_cost'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เดินทางถูกสุด
          </button>
          <button
            type="button"
            onClick={() => onChangeSortMode('true_cost')}
            aria-pressed={sortMode === 'true_cost'}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
              sortMode === 'true_cost'
                ? 'bg-white text-teal-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            งบรวมต่ำสุด
          </button>
        </div>

        {/* Quick Search Filter inside Drawer */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(Array.from(e.target.value).slice(0, SHARED_SEARCH_QUERY_LIMIT).join(''))}
            placeholder="ค้นหาชื่อที่พัก สถานี หรือย่าน"
            aria-label="ค้นหาชื่อที่พัก สถานี หรือย่าน"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {hasMoreMatches && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            แสดงได้ {listings.length.toLocaleString()} จาก {totalListingsCount.toLocaleString()} แห่ง ลองเพิ่มตัวกรองเพื่อให้ผลแคบลง
          </p>
        )}

        {/* Active Filter Chips */}
        {activeFilterTags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {activeFilterTags.map((tag) => (
              <button
                key={tag.key}
                type="button"
                onClick={tag.onRemove}
                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <span>{tag.label}</span>
                <X className="h-2.5 w-2.5" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Clean 3-Zone Listing Cards */}
      <div aria-busy={loading} className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {loading && listings.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4"
              />
            ))}
          </div>
        ) : searchFailed ? (
          <p role="status" className="rounded-2xl border border-rose-200 bg-white p-7 text-center text-sm text-rose-700">
            ค้นหาที่พักไม่สำเร็จ
          </p>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center">
            <p className="text-sm font-semibold text-slate-800">ไม่พบที่พักที่ตรงเงื่อนไข</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {query.trim()
                ? 'ลองเปลี่ยนหรือล้างคำค้นหา หรือขยายเงื่อนไข'
                : 'ลองเพิ่มเวลาเดินทางสูงสุด ขยายงบ หรือเปลี่ยนสายรถไฟฟ้าที่กรอง'}
            </p>
          </div>
        ) : (
          <>
            {visibleItems.map((item) => {
              const isSelected = item.id === selectedListingId;
              const isCompared = compareIds.includes(item.id);
              const canAddMore = compareIds.length < 3 || isCompared;
              const isVerified = item.price_status === 'verified';
              const rent = getListingRentRange(item);
              const rentDate = formatRentSnapshotDate(rent?.updatedAt);
              const commute = item.cost.monthly_commute_thb;
              const monthlyTotal = item.monthly_total_thb ?? (rent ? rent.median + commute : 0);
              const stBench = item.station_rent_benchmark;
              const isDirect = item.route.station_ids.length <= 1;
              const priceLinks = getRealPriceLinks(item);
              const lineMeta = getLineMeta(item.origin_station.line_code);
              const stCode = getStationShortCode(item.origin_station.id);

              return (
                <article
                  key={item.id}
                  ref={(el) => {
                    cardRefs.current[item.id] = el;
                  }}
                  onClick={() => onSelectListing(item)}
                  className={`cursor-pointer rounded-2xl border bg-white p-3.5 transition-all duration-150 ${
                    isSelected
                      ? 'border-indigo-500 shadow-md shadow-indigo-500/10 ring-2 ring-indigo-500/20'
                      : 'border-slate-200/85 hover:border-slate-300 hover:shadow-sm'
                  }`}
                >
                  {/* Zone 1: Clean Title + Commute Time Badge */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold leading-snug text-slate-900">
                        {item.title_th}
                      </h3>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        <span className="font-medium text-slate-600">
                          {item.property_type === 'condo' ? 'คอนโด' : 'อพาร์ตเมนต์'}
                        </span>
                        {item.title_en && item.title_en !== item.title_th ? (
                          <span> · {item.title_en}</span>
                        ) : item.district ? (
                          <span> · {item.district.split('·')[0].trim()}</span>
                        ) : null}
                      </p>
                    </div>

                    <div
                      className={`shrink-0 rounded-xl border px-2.5 py-1 text-right tabular-nums ${ZONE_BADGE[item.zone_color]}`}
                    >
                      <div className="flex items-center justify-end gap-1 text-xs font-bold leading-tight">
                        <Clock className="h-3 w-3" />
                        {item.cost.one_way_minutes} นาที
                      </div>
                      <div className="text-[10px] font-medium opacity-80">
                        {item.cost.monthly_commute_hours} ชม./ด.
                      </div>
                    </div>
                  </div>

                  {/* Zone 2: Single Calm Price Strip */}
                  <div
                    className={`mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-2 ${
                      isVerified
                        ? 'bg-emerald-50/75 ring-1 ring-emerald-200/60'
                        : rent
                          ? 'bg-slate-50/95 ring-1 ring-slate-200/70'
                          : 'bg-slate-50/80'
                    }`}
                  >
                    {isVerified ? (
                      <>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                            <ShieldCheck className="h-3 w-3 shrink-0" />
                            <span>ผู้เช่ายืนยัน ({item.verified_report_count})</span>
                          </div>
                          <div className="text-[17px] font-extrabold tracking-tight tabular-nums text-slate-900">
                            ฿{item.monthly_rent_thb.toLocaleString()}
                            <span className="text-[11px] font-medium text-slate-400">/ด.</span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-[10px] text-slate-500">เช่า + เดินทาง / ด.</div>
                          <div className="text-sm font-extrabold text-indigo-700">
                            ฿{monthlyTotal.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-amber-700">
                            +เดินทาง ฿{commute.toLocaleString()}
                          </div>
                        </div>
                      </>
                    ) : rent ? (
                      <div className="w-full min-w-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 tabular-nums">
                          <div>
                            <div className="text-[10px] font-semibold text-teal-700">ค่าเช่าอ้างอิง / ด.</div>
                            <div className="text-[15px] font-bold text-slate-900">฿{rent.median.toLocaleString()}</div>
                            <div className="text-[10px] text-slate-500">+เดินทาง ฿{commute.toLocaleString()}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500">เช่า + เดินทาง / ด.</div>
                            <div className="text-sm font-extrabold tracking-tight text-indigo-700">
                              {rent.max > rent.min
                                ? `฿${(rent.min + commute).toLocaleString()}–${(rent.max + commute).toLocaleString()}`
                                : `~฿${monthlyTotal.toLocaleString()}`}
                            </div>
                            {rent.max > rent.min && (
                              <div className="text-[10px] text-slate-500">ค่ากลาง ฿{monthlyTotal.toLocaleString()}</div>
                            )}
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-2 border-t border-slate-200/80 pt-1 text-[10px] text-slate-500">
                          <span className="font-semibold text-teal-700">{rent.source}</span>
                          {rentDate && <span>ข้อมูล {rentDate}</span>}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="text-[10px] font-medium text-slate-500">
                            ค่าเดินทางจริง / เดือน
                          </div>
                          <div className="text-[16px] font-extrabold tracking-tight tabular-nums text-indigo-700">
                            {item.cost.monthly_commute_thb === 0
                              ? '฿0 (เดินถึง)'
                              : `฿${item.cost.monthly_commute_thb.toLocaleString()}`}
                          </div>
                        </div>
                        {stBench ? (
                          <div
                            title={`ช่วงราคาตลาดจริงจาก ${stBench.source} (${stBench.sample_count} รายการรอบสถานี ${item.origin_station.name_th})`}
                            className="shrink-0 text-right tabular-nums"
                          >
                            <div className="text-[10px] text-slate-500">
                              เรตรอบสถานี ({stBench.source})
                            </div>
                            <div className="text-xs font-bold text-slate-800">
                              ฿{stBench.p25_monthly_thb.toLocaleString()}–฿
                              {stBench.p75_monthly_thb.toLocaleString()}
                            </div>
                          </div>
                        ) : (
                          <div className="shrink-0 text-right text-[11px] text-slate-400">
                            เช็กราคาจากลิงก์ ↗
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Zone 3: Single Clean Transit Line + Concise Action Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                    {isDirect ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                        {item.home_access.mode === 'walk' ? (
                          <Footprints className="h-3 w-3" />
                        ) : (
                          <Bike className="h-3 w-3 text-orange-600" />
                        )}
                        ตรงถึงออฟฟิศ ~{item.home_access.distance_m} ม.
                      </span>
                    ) : (
                      <>
                        <span
                          title={lineMeta.nameTH}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: lineMeta.color,
                            color: lineMeta.textOnColor,
                          }}
                        >
                          <TrainFront className="h-3 w-3" />
                          <span className="font-mono text-[10px] opacity-90">{stCode}</span>
                          {item.origin_station.name_th}
                        </span>

                        <span
                          title={
                            item.home_access.distance_source === 'osrm_foot'
                              ? 'ระยะเดินตามถนนและซอยจริง (OSRM)'
                              : 'ระยะทางประเมิน (1.40x)'
                          }
                          className="inline-flex items-center gap-1 text-slate-500"
                        >
                          {item.home_access.mode === 'walk' ? (
                            <Footprints className="h-3 w-3 text-slate-400" />
                          ) : (
                            <Bike className="h-3 w-3 text-orange-500" />
                          )}
                          <span>
                            {item.home_access.distance_m} ม.
                            {item.home_access.one_way_cost_thb > 0
                              ? ` (วิน ฿${item.home_access.one_way_cost_thb})`
                              : ''}
                          </span>
                        </span>

                        {item.cost.one_way_fare_thb > 0 && (
                          <span className="ml-auto font-medium tabular-nums text-slate-500">
                            ฿{item.cost.one_way_fare_thb}/เที่ยว
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Expanded Route Breakdown only when card is actively selected */}
                  {isSelected && !isDirect && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-indigo-50/55 px-2.5 py-1.5 text-[11px] text-slate-600">
                      {item.route.legs && item.route.legs.length > 0 && (
                        <span>
                          เส้นทาง:{' '}
                          <strong className="text-slate-800">
                            {item.route.legs
                              .map(
                                (leg) =>
                                  `${OPERATOR_LABEL[leg.operator] || leg.operator} ฿${leg.fare_thb}`
                              )
                              .join(' → ')}
                          </strong>
                        </span>
                      )}
                      {item.office_access.one_way_cost_thb > 0 && (
                        <span className="text-amber-700">
                          • ต่อวินถึงออฟฟิศ ฿{item.office_access.one_way_cost_thb}
                        </span>
                      )}
                      {priceLinks.secondary && (
                        <a
                          href={priceLinks.secondary.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="ml-auto inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                        >
                          {priceLinks.secondary.compactLabel}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Clean Action Footer */}
                  <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                    <div className="flex items-center gap-1">
                      <a
                        href={priceLinks.primary.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                          priceLinks.primary.tone === 'emerald'
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        }`}
                      >
                        {priceLinks.primary.compactLabel}
                        <ExternalLink className="h-3 w-3" />
                      </a>

                      <a
                        href={buildGoogleMapsUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="ดูรูปและรีวิวบน Google Maps"
                        className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                      </a>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenReportPrice(item);
                        }}
                        title="บันทึกราคาเช่าจริง + แนบลิงก์"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>แจ้งราคา</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!canAddMore}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCompare(item.id);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        isCompared
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : canAddMore
                            ? 'border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700'
                            : 'cursor-not-allowed bg-slate-100 text-slate-400'
                      }`}
                    >
                      {isCompared ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                      {isCompared ? 'เลือกแล้ว' : 'เทียบ'}
                    </button>
                  </div>
                </article>
              );
            })}

            {visibleCount < listings.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
              >
                แสดงเพิ่มอีก {Math.min(PAGE_SIZE, listings.length - visibleCount)} แห่ง (เหลือ{' '}
                {(listings.length - visibleCount).toLocaleString()} แห่ง)
              </button>
            )}
          </>
        )}
      </div>

      {/* Sticky Compare Bar */}
      {compareIds.length > 0 && (
        <div className="border-t border-indigo-100 bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                เลือกเทียบแล้ว {compareIds.length}/3 แห่ง
              </div>
              <div className="text-[11px] text-slate-500">
                {compareIds.length < 2
                  ? 'เลือกอีกอย่างน้อย 1 แห่งเพื่อเปรียบเทียบ'
                  : 'เทียบค่าเช่า ค่าเดินทาง และเวลาต่อเดือน'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onClearCompare}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                title="ล้างรายการที่เลือก"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={compareIds.length < 2}
                onClick={onOpenCompare}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Scale className="h-3.5 w-3.5" />
                เปรียบเทียบเลย
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
