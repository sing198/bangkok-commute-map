import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bike,
  Check,
  Clock,
  Cross,
  ExternalLink,
  Footprints,
  Heart,
  Link2,
  MapPin,
  MessageSquarePlus,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  StickyNote,
  Store,
  TrainFront,
  Trees,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  OPERATOR_LABEL,
  type BuildingAmenities,
  type ListingResult,
  type SortMode,
  type ZoneColor,
} from '../types/commute';
import { buildGoogleMapsUrl, getRealPriceLinks } from '../utils/externalLinks';
import {
  getListingDisplayTitle,
  getListingSubTitle,
  getPropertyTypeLabel,
  getStationDisplayName,
  pickText,
  useI18n,
  type Language,
} from '../utils/i18n';
import { formatRentSnapshotDate, getListingRentRange } from '../utils/rentPricing';
import { SHARED_SEARCH_QUERY_LIMIT } from '../utils/sharedSearch';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

function formatMeters(m: number, lang: Language): string {
  if (m >= 1000) {
    return `${(m / 1000).toFixed(1)} ${lang === 'en' ? 'km' : 'กม.'}`;
  }
  return `${m} ${lang === 'en' ? 'm' : 'ม.'}`;
}

function walkScoreStyle(score: number): string {
  if (score >= 75) return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80';
  if (score >= 50) return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80';
  return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/80';
}

function shortenPoiName(name: string, maxLen = 16): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

function renderAmenityChips(
  am: BuildingAmenities,
  expanded: boolean,
  lang: Language
) {
  const convName = pickText(lang, am.conv_th, am.conv_en) || (lang === 'en' ? 'Convenience' : 'ร้านสะดวกซื้อ');
  const superName = pickText(lang, am.super_th, am.super_en) || (lang === 'en' ? 'Supermarket' : 'ซูเปอร์ฯ');
  const mallName = pickText(lang, am.mall_th, am.mall_en) || (lang === 'en' ? 'Mall' : 'ห้าง');
  const parkName = pickText(lang, am.park_th, am.park_en) || (lang === 'en' ? 'Park' : 'สวนสาธารณะ');
  const hospName = pickText(lang, am.hosp_th, am.hosp_en) || (lang === 'en' ? 'Hospital' : 'รพ.');

  const showConv = Boolean(am.conv_m && (expanded || am.conv_m <= 650));
  const showMall = Boolean(am.mall_m && (expanded || am.mall_m <= 1400));
  const showSuper = Boolean(am.super_m && (expanded || (!showMall && am.super_m <= 1100)));
  const showPark = Boolean(am.park_m && (expanded || am.park_m <= 1200));
  const showHosp = Boolean(am.hosp_m && (expanded || am.hosp_m <= 1200));

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
      <span
        title={
          lang === 'en'
            ? `Neighborhood Walkability Score ${am.score}/100 (OpenStreetMap POIs${am.conv_500m ? ` · ${am.conv_500m} convenience stores within 500m` : ''})`
            : `คะแนนทำเลรอบตึก ${am.score}/100 จากข้อมูล OpenStreetMap จริง${am.conv_500m ? ` · ร้านสะดวกซื้อในระยะ 500 ม. จำนวน ${am.conv_500m} แห่ง` : ''}`
        }
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold tabular-nums ${walkScoreStyle(am.score)}`}
      >
        {lang === 'en' ? `Walk ${am.score}` : `ทำเล ${am.score}`}
      </span>

      {showConv && am.conv_m && (
        <span
          title={`${convName} (~${formatMeters(am.conv_m, lang)})`}
          className="inline-flex items-center gap-0.5 rounded-md bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700"
        >
          <Store className="h-2.5 w-2.5 shrink-0 text-emerald-600" />
          <span>{shortenPoiName(convName, 12)}</span>
          <span className="tabular-nums text-slate-500">{formatMeters(am.conv_m, lang)}</span>
        </span>
      )}

      {showMall && am.mall_m && (
        <span
          title={`${mallName} (~${formatMeters(am.mall_m, lang)})`}
          className="inline-flex items-center gap-0.5 rounded-md bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700"
        >
          <ShoppingBag className="h-2.5 w-2.5 shrink-0 text-violet-600" />
          <span>{shortenPoiName(mallName, expanded ? 22 : 14)}</span>
          <span className="tabular-nums text-slate-500">{formatMeters(am.mall_m, lang)}</span>
        </span>
      )}

      {showSuper && am.super_m && (
        <span
          title={`${superName} (~${formatMeters(am.super_m, lang)})`}
          className="inline-flex items-center gap-0.5 rounded-md bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700"
        >
          <ShoppingCart className="h-2.5 w-2.5 shrink-0 text-sky-600" />
          <span>{shortenPoiName(superName, expanded ? 20 : 12)}</span>
          <span className="tabular-nums text-slate-500">{formatMeters(am.super_m, lang)}</span>
        </span>
      )}

      {showPark && am.park_m && (
        <span
          title={`${parkName} (~${formatMeters(am.park_m, lang)})`}
          className="inline-flex items-center gap-0.5 rounded-md bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700"
        >
          <Trees className="h-2.5 w-2.5 shrink-0 text-teal-600" />
          <span>{expanded ? shortenPoiName(parkName, 20) : lang === 'en' ? 'Park' : 'สวน'}</span>
          <span className="tabular-nums text-slate-500">{formatMeters(am.park_m, lang)}</span>
        </span>
      )}

      {showHosp && am.hosp_m && (
        <span
          title={`${hospName} (~${formatMeters(am.hosp_m, lang)})`}
          className="inline-flex items-center gap-0.5 rounded-md bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700"
        >
          <Cross className="h-2.5 w-2.5 shrink-0 text-rose-500" />
          <span>{expanded ? shortenPoiName(hospName, 20) : lang === 'en' ? 'Hosp.' : 'รพ.'}</span>
          <span className="tabular-nums text-slate-500">{formatMeters(am.hosp_m, lang)}</span>
        </span>
      )}
    </div>
  );
}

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
  savedIds: Set<string>;
  savedNotesById: Map<string, string>;
  savedCount: number;
  onToggleSave: (listing: ListingResult) => void;
  onOpenShortlist: () => void;
  onOpenSweetSpot: () => void;
  onOpenNeighborhoods: () => void;
  onResetFilters: () => void;
  onExpandCommuteTime: () => void;
  maxMinutes: number;
  isDualMode: boolean;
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
  savedIds,
  savedNotesById,
  savedCount,
  onToggleSave,
  onOpenShortlist,
  onOpenSweetSpot,
  onOpenNeighborhoods,
  onResetFilters,
  onExpandCommuteTime,
  maxMinutes,
  isDualMode,
  activeFilterTags = [],
  loading,
  searchFailed,
}: ListingDrawerProps) {
  const { lang, t } = useI18n();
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
            <h2 className="text-sm font-bold text-slate-900">
              {t('ที่พักที่ตรงเงื่อนไข', 'Matching Places')}
            </h2>
            {!loading && !searchFailed && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold tabular-nums text-indigo-700">
                {totalListingsCount.toLocaleString()}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onShare}
            aria-label={t('คัดลอกลิงก์การค้นหา', 'Copy search link')}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {shareStatus === 'copied' ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Link2 aria-hidden="true" className="h-3.5 w-3.5" />}
            {shareStatus === 'copied' ? t('คัดลอกแล้ว', 'Copied') : t('คัดลอกลิงก์', 'Share link')}
          </button>
        </div>
        <div role="status" className={shareStatus === 'failed' ? 'mt-1 text-[11px] text-rose-700' : 'sr-only'}>
          {shareStatus === 'copied' && t('คัดลอกลิงก์การค้นหาแล้ว', 'Search link copied')}
          {shareStatus === 'failed' && t('คัดลอกลิงก์ไม่ได้ ลองคัดลอกจากแถบที่อยู่', 'Copy failed; copy from the address bar')}
        </div>

        {/* Feature Shortcuts: Sweet-Spot Chart + Neighborhood Ranking + Saved Shortlist */}
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onOpenSweetSpot}
            disabled={loading || listings.length === 0}
            className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200/90 bg-emerald-50/80 px-2 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <TrendingDown className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{t('กราฟคุ้มค่า', 'Sweet-Spot')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNeighborhoods}
            disabled={loading || listings.length === 0}
            className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-indigo-200/90 bg-indigo-50/80 px-2 py-1.5 text-[11px] font-bold text-indigo-800 transition hover:border-indigo-300 hover:bg-indigo-100/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            <span>{t('เทียบย่าน', 'Areas')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenShortlist}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
              savedCount > 0
                ? 'border-rose-200 bg-rose-50/90 text-rose-700 hover:bg-rose-100/80'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-rose-200 hover:bg-rose-50/60 hover:text-rose-700'
            }`}
          >
            <Heart
              className={`h-3.5 w-3.5 shrink-0 ${savedCount > 0 ? 'fill-rose-500 text-rose-500' : ''}`}
            />
            <span>{t('บันทึกไว้', 'Saved')}</span>
            {savedCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-extrabold text-white tabular-nums">
                {savedCount}
              </span>
            )}
          </button>
        </div>

        {/* 4-Tab Segmented Sort */}
        <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onChangeSortMode('time')}
            aria-pressed={sortMode === 'time'}
            className={`rounded-lg py-1.5 text-[10.5px] font-semibold transition ${
              sortMode === 'time'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isDualMode ? t('สมดุล 2 คน', 'Midpoint') : t('เร็วสุด', 'Fastest')}
          </button>
          <button
            type="button"
            onClick={() => onChangeSortMode('commute_cost')}
            aria-pressed={sortMode === 'commute_cost'}
            className={`rounded-lg py-1.5 text-[10.5px] font-semibold transition ${
              sortMode === 'commute_cost'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('เดินทางถูก', 'Low Fare')}
          </button>
          <button
            type="button"
            onClick={() => onChangeSortMode('true_cost')}
            aria-pressed={sortMode === 'true_cost'}
            className={`rounded-lg py-1.5 text-[10.5px] font-semibold transition ${
              sortMode === 'true_cost'
                ? 'bg-white text-teal-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('งบรวมต่ำ', 'Low Total')}
          </button>
          <button
            type="button"
            onClick={() => onChangeSortMode('walkability')}
            aria-pressed={sortMode === 'walkability'}
            className={`rounded-lg py-1.5 text-[10.5px] font-semibold transition ${
              sortMode === 'walkability'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('ทำเลดีสุด', 'Walkable')}
          </button>
        </div>

        {/* Quick Search Filter inside Drawer */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(Array.from(e.target.value).slice(0, SHARED_SEARCH_QUERY_LIMIT).join(''))}
            placeholder={t('ค้นหาชื่อที่พัก สถานี หรือย่าน', 'Filter by building, station, or area')}
            aria-label={t('ค้นหาชื่อที่พัก สถานี หรือย่าน', 'Filter by building, station, or area')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {hasMoreMatches && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            {t(
              `แสดงได้ ${listings.length.toLocaleString()} จาก ${totalListingsCount.toLocaleString()} แห่ง ลองเพิ่มตัวกรองเพื่อให้ผลแคบลง`,
              `Showing ${listings.length.toLocaleString()} of ${totalListingsCount.toLocaleString()} places — narrow filters to refine`
            )}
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
            {t('ค้นหาที่พักไม่สำเร็จ', 'Failed to load listings')}
          </p>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
            <p className="text-sm font-bold text-slate-800">
              {t('ไม่พบที่พักที่ตรงเงื่อนไข', 'No matching places found')}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {query.trim()
                ? t('ลองเปลี่ยนหรือล้างคำค้นหา หรือขยายเงื่อนไข', 'Try clearing your search term or widening filters')
                : t(
                    'ลองเพิ่มเวลาเดินทางสูงสุด ขยายงบ หรือเปลี่ยนสายรถไฟฟ้าที่กรอง',
                    'Try increasing max commute time, budget, or clearing line filters'
                  )}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              {maxMinutes < 45 && (
                <button
                  type="button"
                  onClick={onExpandCommuteTime}
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  {t('ขยายเวลาเป็น 45 นาที', 'Expand to 45 min')}
                </button>
              )}
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {t('ล้างตัวกรองทั้งหมด', 'Reset all filters')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {visibleItems.map((item) => {
              const isSelected = item.id === selectedListingId;
              const isCompared = compareIds.includes(item.id);
              const isSaved = savedIds.has(item.id);
              const savedNote = savedNotesById.get(item.id) ?? '';
              const canAddMore = compareIds.length < 3 || isCompared;
              const isVerified = item.price_status === 'verified';
              const isDual = Boolean(item.commute_b);
              const rent = getListingRentRange(item);
              const rentDate = formatRentSnapshotDate(rent?.updatedAt);
              const commute = isDual
                ? item.combined_monthly_commute_thb ?? item.cost.monthly_commute_thb
                : item.cost.monthly_commute_thb;
              const monthlyTotal = item.monthly_total_thb ?? (rent ? rent.median + commute : 0);
              const stBench = item.station_rent_benchmark;
              const isDirect = item.route.station_ids.length <= 1;
              const priceLinks = getRealPriceLinks(item);
              const lineMeta = getLineMeta(item.origin_station.line_code);
              const stCode = getStationShortCode(item.origin_station.id);
              const lineBMeta = item.commute_b
                ? getLineMeta(item.commute_b.origin_station.line_code)
                : null;
              const stBCode = item.commute_b
                ? getStationShortCode(item.commute_b.origin_station.id)
                : '';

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
                      : isSaved
                        ? 'border-rose-200/90 hover:-translate-y-[1px] hover:border-rose-300 hover:shadow-md hover:shadow-slate-900/5'
                        : 'border-slate-200/85 hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-md hover:shadow-slate-900/5'
                  }`}
                >
                  {/* Zone 1: Clean Title + Heart Save + Commute Time Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold leading-snug text-slate-900">
                        {getListingDisplayTitle(item, lang)}
                      </h3>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        <span className="font-medium text-slate-600">
                          {getPropertyTypeLabel(item.property_type, lang)}
                        </span>
                        {getListingSubTitle(item, lang) ? (
                          <span> · {getListingSubTitle(item, lang)}</span>
                        ) : item.district ? (
                          <span> · {item.district.split('·')[0].trim()}</span>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-start gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSave(item);
                        }}
                        title={isSaved ? t('ลบออกจากที่บันทึกไว้', 'Remove from saved') : t('บันทึกไว้ดูทีหลัง', 'Save to shortlist')}
                        aria-label={isSaved ? `Remove ${item.title_en || item.title_th}` : `Save ${item.title_en || item.title_th}`}
                        className={`rounded-xl border p-1.5 transition active:scale-95 ${
                          isSaved
                            ? 'border-rose-200 bg-rose-50 text-rose-500 hover:bg-rose-100'
                            : 'border-slate-200/80 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-500'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-rose-500' : ''}`} />
                      </button>

                      <div
                        className={`shrink-0 rounded-xl border px-2 py-1 text-right tabular-nums ${ZONE_BADGE[item.zone_color]}`}
                      >
                        {item.commute_b ? (
                          <>
                            <div className="flex items-center justify-end gap-1 text-[11px] font-bold leading-tight">
                              <span className="text-indigo-700">
                                A {item.cost.one_way_minutes}{t('น.', 'm')}
                              </span>
                              <span className="opacity-40">·</span>
                              <span className="text-rose-600">
                                B {item.commute_b.cost.one_way_minutes}{t('น.', 'm')}
                              </span>
                            </div>
                            <div className="text-[10px] font-medium opacity-80">
                              {(item.commute_time_diff_minutes ?? 0) <= 3
                                ? t('สมดุลพอดี!', 'Balanced!')
                                : t(`ต่างกัน ${item.commute_time_diff_minutes} น.`, `Δ ${item.commute_time_diff_minutes} min`)}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex items-center justify-end gap-1 text-xs font-bold leading-tight">
                              <Clock className="h-3 w-3" />
                              {item.cost.one_way_minutes} {t('นาที', 'min')}
                            </div>
                            <div className="text-[10px] font-medium opacity-80">
                              {item.cost.monthly_commute_hours} {t('ชม./ด.', 'hrs/mo')}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Saved Note Preview Pill (if user saved a note) */}
                  {savedNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenShortlist();
                      }}
                      className="mt-2 flex w-full items-center gap-1.5 rounded-lg bg-amber-50/90 px-2.5 py-1 text-left text-[11px] font-medium text-amber-900 ring-1 ring-amber-200/70 transition hover:bg-amber-100/70"
                    >
                      <StickyNote className="h-3 w-3 shrink-0 text-amber-600" />
                      <span className="truncate">{savedNote}</span>
                    </button>
                  )}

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
                            <span>
                              {t(
                                `ผู้เช่ายืนยัน (${item.verified_report_count})`,
                                `Verified (${item.verified_report_count})`
                              )}
                            </span>
                          </div>
                          <div className="text-[17px] font-extrabold tracking-tight tabular-nums text-slate-900">
                            ฿{item.monthly_rent_thb.toLocaleString()}
                            <span className="text-[11px] font-medium text-slate-400">
                              {t('/ด.', '/mo')}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-[10px] text-slate-500">
                            {isDual
                              ? t('เช่า + เดินทาง 2 คน / ด.', 'Rent + 2P commute / mo')
                              : t('เช่า + เดินทาง / ด.', 'Rent + commute / mo')}
                          </div>
                          <div className="text-sm font-extrabold text-indigo-700">
                            ฿{monthlyTotal.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-amber-700">
                            {isDual ? t('+เดินทาง 2 คน', '+2P fare') : t('+เดินทาง', '+fare')} ฿
                            {commute.toLocaleString()}
                          </div>
                        </div>
                      </>
                    ) : rent ? (
                      <div className="w-full min-w-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 tabular-nums">
                          <div>
                            <div className="text-[10px] font-semibold text-teal-700">
                              {t('ค่าเช่าอ้างอิง / ด.', 'Market rent / mo')}
                            </div>
                            <div className="text-[15px] font-bold text-slate-900">฿{rent.median.toLocaleString()}</div>
                            <div className="text-[10px] text-slate-500">
                              {isDual ? t('+เดินทาง 2 คน', '+2P fare') : t('+เดินทาง', '+fare')} ฿
                              {commute.toLocaleString()}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500">
                              {isDual
                                ? t('เช่า + เดินทาง 2 คน / ด.', 'Rent + 2P commute / mo')
                                : t('เช่า + เดินทาง / ด.', 'Rent + commute / mo')}
                            </div>
                            <div className="text-sm font-extrabold tracking-tight text-indigo-700">
                              {rent.max > rent.min
                                ? `฿${(rent.min + commute).toLocaleString()}–${(rent.max + commute).toLocaleString()}`
                                : `~฿${monthlyTotal.toLocaleString()}`}
                            </div>
                            {rent.max > rent.min && (
                              <div className="text-[10px] text-slate-500">
                                {t('ค่ากลาง', 'Median')} ฿{monthlyTotal.toLocaleString()}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-2 border-t border-slate-200/80 pt-1 text-[10px] text-slate-500">
                          <span className="font-semibold text-teal-700">{rent.source}</span>
                          {rentDate && (
                            <span>
                              {t('ข้อมูล', 'Updated')} {rentDate}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="text-[10px] font-medium text-slate-500">
                            {isDual
                              ? t('ค่าเดินทางรวม 2 คน / เดือน', 'Combined 2P commute / mo')
                              : t('ค่าเดินทางจริง / เดือน', 'Monthly commute cost')}
                          </div>
                          <div className="text-[16px] font-extrabold tracking-tight tabular-nums text-indigo-700">
                            {commute === 0
                              ? t('฿0 (เดินถึง)', '฿0 (Walkable)')
                              : `฿${commute.toLocaleString()}`}
                          </div>
                        </div>
                        {stBench ? (
                          <div
                            title={`${stBench.source} (${stBench.sample_count})`}
                            className="shrink-0 text-right tabular-nums"
                          >
                            <div className="text-[10px] text-slate-500">
                              {t('เรตรอบสถานี', 'Station range')} ({stBench.source})
                            </div>
                            <div className="text-xs font-bold text-slate-800">
                              ฿{stBench.p25_monthly_thb.toLocaleString()}–฿
                              {stBench.p75_monthly_thb.toLocaleString()}
                            </div>
                          </div>
                        ) : (
                          <div className="shrink-0 text-right text-[11px] text-slate-400">
                            {t('เช็กราคาจากลิงก์ ↗', 'Check listing ↗')}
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
                        {t('ตรงถึงออฟฟิศ', 'Direct to office')} ~{item.home_access.distance_m} {t('ม.', 'm')}
                      </span>
                    ) : (
                      <>
                        <span
                          title={lang === 'en' ? lineMeta.nameEN : lineMeta.nameTH}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: lineMeta.color,
                            color: lineMeta.textOnColor,
                          }}
                        >
                          <TrainFront className="h-3 w-3" />
                          <span className="font-mono text-[10px] opacity-90">{stCode}</span>
                          {getStationDisplayName(item.origin_station, lang)}
                        </span>

                        <span
                          title={
                            item.home_access.distance_source === 'osrm_foot'
                              ? t('ระยะเดินตามถนนและซอยจริง (OSRM)', 'Actual street walking distance (OSRM)')
                              : t('ระยะทางประเมิน (1.40x)', 'Estimated street distance (1.40x)')
                          }
                          className="inline-flex items-center gap-1 text-slate-500"
                        >
                          {item.home_access.mode === 'walk' ? (
                            <Footprints className="h-3 w-3 text-slate-400" />
                          ) : (
                            <Bike className="h-3 w-3 text-orange-500" />
                          )}
                          <span>
                            {item.home_access.distance_m} {t('ม.', 'm')}
                            {item.home_access.one_way_cost_thb > 0
                              ? ` (${t('วิน', 'win')} ฿${item.home_access.one_way_cost_thb})`
                              : ''}
                          </span>
                        </span>

                        {item.cost.one_way_fare_thb > 0 && (
                          <span className="ml-auto font-medium tabular-nums text-slate-500">
                            ฿{item.cost.one_way_fare_thb}{t('/เที่ยว', '/trip')}
                          </span>
                        )}
                      </>
                    )}
                    {item.commute_b &&
                      lineBMeta &&
                      item.commute_b.origin_station.id !== item.origin_station.id && (
                        <span
                          title={`B: ${lang === 'en' ? lineBMeta.nameEN : lineBMeta.nameTH}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-rose-300"
                          style={{
                            backgroundColor: lineBMeta.color,
                            color: lineBMeta.textOnColor,
                          }}
                        >
                          <span className="rounded bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                            B
                          </span>
                          <span className="font-mono text-[10px] opacity-90">{stBCode}</span>
                          {getStationDisplayName(item.commute_b.origin_station, lang)}
                        </span>
                      )}
                  </div>

                  {/* Walkability & Real OpenStreetMap POI Badges */}
                  {item.amenities && renderAmenityChips(item.amenities, isSelected, lang)}

                  {/* Expanded Route Breakdown only when card is actively selected */}
                  {isSelected && (!isDirect || item.commute_b) && (
                    <div className="mt-2 space-y-1.5 rounded-lg bg-indigo-50/55 px-2.5 py-1.5 text-[11px] text-slate-600">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.commute_b && (
                          <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                            งาน A
                          </span>
                        )}
                        {!isDirect && item.route.legs && item.route.legs.length > 0 ? (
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
                        ) : (
                          <span>ตรงถึงจุดหมาย A (~{item.home_access.distance_m} ม.)</span>
                        )}
                        {item.office_access.one_way_cost_thb > 0 && (
                          <span className="text-amber-700">
                            • ต่อวิน ฿{item.office_access.one_way_cost_thb}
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

                      {item.commute_b && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-indigo-100/90 pt-1">
                          <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                            งาน B
                          </span>
                          {item.commute_b.route.station_ids.length > 1 &&
                          item.commute_b.route.legs &&
                          item.commute_b.route.legs.length > 0 ? (
                            <span>
                              เส้นทาง:{' '}
                              <strong className="text-slate-800">
                                {item.commute_b.route.legs
                                  .map(
                                    (leg) =>
                                      `${OPERATOR_LABEL[leg.operator] || leg.operator} ฿${leg.fare_thb}`
                                  )
                                  .join(' → ')}
                              </strong>{' '}
                              (฿{item.commute_b.cost.monthly_commute_thb.toLocaleString()}/ด.)
                            </span>
                          ) : (
                            <span>
                              ตรงถึงจุดหมาย B (~{item.commute_b.home_access.distance_m} ม. · ฿
                              {item.commute_b.cost.monthly_commute_thb.toLocaleString()}/ด.)
                            </span>
                          )}
                        </div>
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
                        title={t('บันทึกราคาเช่าจริง + แนบลิงก์', 'Report real rent + listing link')}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>{t('แจ้งราคา', 'Report')}</span>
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
                      {isCompared ? t('เลือกแล้ว', 'Added') : t('เทียบ', 'Compare')}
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
                {t(
                  `แสดงเพิ่มอีก ${Math.min(PAGE_SIZE, listings.length - visibleCount)} แห่ง (เหลือ ${(listings.length - visibleCount).toLocaleString()} แห่ง)`,
                  `Show ${Math.min(PAGE_SIZE, listings.length - visibleCount)} more (${(listings.length - visibleCount).toLocaleString()} remaining)`
                )}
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
                {t(`เลือกเทียบแล้ว ${compareIds.length}/3 แห่ง`, `Selected ${compareIds.length}/3 to compare`)}
              </div>
              <div className="text-[11px] text-slate-500">
                {compareIds.length < 2
                  ? t('เลือกอีกอย่างน้อย 1 แห่งเพื่อเปรียบเทียบ', 'Pick at least 1 more to compare')
                  : t('เทียบค่าเช่า ค่าเดินทาง และเวลาต่อเดือน', 'Compare rent, commute cost & monthly hours')}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onClearCompare}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                title={t('ล้างรายการที่เลือก', 'Clear selection')}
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
                {t('เปรียบเทียบเลย', 'Compare now')}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
