import {
  Check,
  Clock,
  ExternalLink,
  Footprints,
  Heart,
  MapPin,
  Plus,
  Radar,
  TrainFront,
  X,
} from 'lucide-react';
import type { ListingResult } from '../types/commute';
import { buildGoogleMapsUrl, getRealPriceLinks } from '../utils/externalLinks';
import {
  getListingDisplayTitle,
  getPropertyTypeLabel,
  getStationDisplayName,
  useI18n,
} from '../utils/i18n';
import { getListingRentRange } from '../utils/rentPricing';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

interface SelectedListingMapCardProps {
  listing: ListingResult;
  isSaved: boolean;
  isCompared: boolean;
  canCompareMore: boolean;
  showWalkContext: boolean;
  onToggleWalkContext: () => void;
  onToggleSave: (listing: ListingResult) => void;
  onToggleCompare: (id: string) => void;
  onClose: () => void;
}

export function SelectedListingMapCard({
  listing,
  isSaved,
  isCompared,
  canCompareMore,
  showWalkContext,
  onToggleWalkContext,
  onToggleSave,
  onToggleCompare,
  onClose,
}: SelectedListingMapCardProps) {
  const { lang, t } = useI18n();
  const rent = getListingRentRange(listing);
  const isDual = Boolean(listing.commute_b);
  const commute = isDual
    ? listing.combined_monthly_commute_thb ?? listing.cost.monthly_commute_thb
    : listing.cost.monthly_commute_thb;
  const total = listing.monthly_total_thb ?? (rent ? rent.median + commute : 0);
  const lineMeta = getLineMeta(listing.origin_station.line_code);
  const stCode = getStationShortCode(listing.origin_station.id);
  const priceLinks = getRealPriceLinks(listing);
  const isDirect = listing.route.station_ids.length <= 1;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bkk-animate-in absolute bottom-12 left-3 right-16 z-[460] max-w-[390px] overflow-hidden rounded-2xl border border-slate-200/95 bg-white/97 p-3.5 shadow-2xl shadow-slate-900/18 backdrop-blur-md sm:right-auto"
    >
      {/* Top Row: Title + Quick Heart + Close */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              {getPropertyTypeLabel(listing.property_type, lang)}
            </span>
            {listing.amenities && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  listing.amenities.score >= 75
                    ? 'bg-emerald-50 text-emerald-700'
                    : listing.amenities.score >= 50
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {lang === 'en' ? `Walk ${listing.amenities.score}` : `ทำเล ${listing.amenities.score}`}
              </span>
            )}
          </div>
          <h3 className="mt-1 truncate text-sm font-extrabold text-slate-900">
            {getListingDisplayTitle(listing, lang)}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleSave(listing)}
            title={isSaved ? t('ลบออกจากที่บันทึกไว้', 'Remove from saved') : t('บันทึกที่พักนี้', 'Save place')}
            className={`rounded-lg border p-1.5 transition active:scale-95 ${
              isSaved
                ? 'border-rose-200 bg-rose-50 text-rose-500'
                : 'border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:text-rose-500'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-rose-500' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดพรีวิวที่พัก', 'Close place preview')}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Commute & Price Highlight Strip */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-slate-50/90 px-3 py-2 tabular-nums">
        <div>
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Clock className="h-3 w-3 text-indigo-500" />
            {isDual ? t('เวลาเดินทาง (2 คน)', 'Commute (2P)') : t('เวลาเดินทาง', 'Commute')}
          </div>
          <div className="mt-0.5 text-xs font-extrabold text-slate-900">
            {listing.commute_b ? (
              <span>
                <span className="text-indigo-700">A {listing.cost.one_way_minutes}{t('น.', 'm')}</span>
                {' · '}
                <span className="text-rose-600">B {listing.commute_b.cost.one_way_minutes}{t('น.', 'm')}</span>
              </span>
            ) : (
              `${listing.cost.one_way_minutes} ${t('นาที/เที่ยว', 'min/trip')}`
            )}
          </div>
        </div>

        <div className="text-right">
          <div className="text-[10px] text-slate-400">
            {total > 0
              ? isDual
                ? t('เช่า + เดินทาง 2 คน', 'Rent + 2P fare')
                : t('เช่า + เดินทาง/ด.', 'Rent + fare/mo')
              : isDual
                ? t('เดินทางรวม 2 คน/ด.', '2P commute/mo')
                : t('ค่าเดินทาง/ด.', 'Commute/mo')}
          </div>
          <div className="mt-0.5 text-xs font-extrabold text-indigo-700">
            {total > 0
              ? `~฿${total.toLocaleString()}${t('/ด.', '/mo')}`
              : `฿${commute.toLocaleString()}${t('/ด.', '/mo')}`}
          </div>
        </div>
      </div>

      {/* Station + Walk Summary */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
        {isDirect ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
            <Footprints className="h-3 w-3" />
            {t('ตรงถึงจุดหมาย', 'Direct')} ~{listing.home_access.distance_m} {t('ม.', 'm')}
          </span>
        ) : (
          <>
            <span
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: lineMeta.color, color: lineMeta.textOnColor }}
            >
              <TrainFront className="h-3 w-3" />
              <span className="font-mono">{stCode}</span>
              {getStationDisplayName(listing.origin_station, lang)}
            </span>
            <span className="text-slate-500">
              {listing.home_access.distance_m} {t('ม.', 'm')}
            </span>
          </>
        )}
        <button
          type="button"
          aria-pressed={showWalkContext}
          onClick={onToggleWalkContext}
          className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
            showWalkContext
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
          }`}
        >
          <Radar className="h-3 w-3" />
          <span>{t('รัศมีเดิน & POI', 'Walk Ring & POIs')}</span>
        </button>
      </div>

      {/* Quick Actions */}
      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1.5">
          <a
            href={priceLinks.primary.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
          >
            {priceLinks.primary.compactLabel}
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={buildGoogleMapsUrl(listing)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
          >
            <MapPin className="h-3 w-3" />
            Maps
          </a>
        </div>

        <button
          type="button"
          disabled={!canCompareMore}
          onClick={() => onToggleCompare(listing.id)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
            isCompared
              ? 'bg-indigo-600 text-white'
              : canCompareMore
                ? 'border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700'
                : 'cursor-not-allowed bg-slate-100 text-slate-400'
          }`}
        >
          {isCompared ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          {isCompared ? t('เลือกแล้ว', 'Added') : t('เทียบ', 'Compare')}
        </button>
      </div>
    </div>
  );
}
