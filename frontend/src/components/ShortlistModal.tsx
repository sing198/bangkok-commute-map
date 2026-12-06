import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  ExternalLink,
  Heart,
  Link2,
  MapPin,
  Scale,
  StickyNote,
  TrainFront,
  Trash2,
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
import type { SharedShortlistItem } from '../utils/sharedSearch';
import {
  MAX_SHORTLIST_NOTE_CHARS,
  type ShortlistEntry,
} from '../utils/shortlist';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

interface ShortlistModalProps {
  open: boolean;
  entries: ShortlistEntry[];
  sharedItems: SharedShortlistItem[];
  liveListings: ListingResult[];
  isDualMode: boolean;
  onUpdateNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onImportShared: () => void;
  onDismissShared: () => void;
  onFocusListing: (listing: ListingResult | ShortlistEntry) => void;
  onCompareSaved: (ids: string[]) => void;
  onCopyShareUrl: (items: SharedShortlistItem[]) => Promise<boolean>;
  onClose: () => void;
}

export function ShortlistModal({
  open,
  entries,
  sharedItems,
  liveListings,
  isDualMode,
  onUpdateNote,
  onRemove,
  onClearAll,
  onImportShared,
  onDismissShared,
  onFocusListing,
  onCompareSaved,
  onCopyShareUrl,
  onClose,
}: ShortlistModalProps) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [viewSharedTab, setViewSharedTab] = useState(sharedItems.length > 0 && entries.length === 0);

  const liveById = useMemo(() => {
    const map = new Map<string, ListingResult>();
    for (const item of liveListings) {
      map.set(item.id, item);
    }
    return map;
  }, [liveListings]);

  if (!open) return null;

  const showingShared = sharedItems.length > 0 && viewSharedTab;

  const handleCopy = async () => {
    const payload: SharedShortlistItem[] = showingShared
      ? sharedItems
      : entries.map((e) => ({ id: e.id, note: e.note }));
    if (payload.length === 0) return;
    const ok = await onCopyShareUrl(payload);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const comparableIds = (showingShared ? sharedItems.map((s) => s.id) : entries.map((e) => e.id)).slice(0, 3);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[1000] flex items-center justify-end bg-slate-900/45 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-500">
                <Heart className="h-4.5 w-4.5 fill-rose-500" />
              </div>
              <div>
                <h2 className="text-[15px] font-bold text-slate-900">
                  {t('ที่พักที่บันทึกไว้', 'Saved Shortlist')}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {t(
                    'เก็บไว้ในเครื่อง จดโน้ต และแชร์ให้เพื่อนหรือแฟนช่วยเลือกได้',
                    'Stored locally with notes — share one link with your partner or friends'
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดรายการที่บันทึกไว้"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Shared shortlist banner when opened via shared link */}
          {sharedItems.length > 0 && (
            <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900">
                  มีรายการที่แชร์มากับลิงก์นี้ ({sharedItems.length} แห่ง)
                </span>
                <button
                  type="button"
                  onClick={onDismissShared}
                  className="text-[11px] font-medium text-indigo-500 hover:text-indigo-800"
                >
                  ซ่อน
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onImportShared();
                    setViewSharedTab(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700"
                >
                  <Download className="h-3 w-3" />
                  บันทึกลงรายการของฉัน
                </button>
                <div className="ml-auto inline-flex rounded-lg bg-white/80 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setViewSharedTab(true)}
                    className={`rounded-md px-2 py-0.5 font-semibold transition ${
                      showingShared ? 'bg-indigo-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    ที่แชร์ ({sharedItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewSharedTab(false)}
                    className={`rounded-md px-2 py-0.5 font-semibold transition ${
                      !showingShared ? 'bg-indigo-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    ของฉัน ({entries.length})
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4">
          {showingShared ? (
            sharedItems.map((sh) => {
              const live = liveById.get(sh.id);
              const lineMeta = live ? getLineMeta(live.origin_station.line_code) : null;
              const stCode = live ? getStationShortCode(live.origin_station.id) : '';
              const rent = live ? getListingRentRange(live) : null;
              return (
                <article
                  key={sh.id}
                  className="rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-slate-900">
                        {live ? live.title_th : `รหัสที่พัก ${sh.id}`}
                      </h3>
                      {live && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {lineMeta && (
                            <span
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: lineMeta.color,
                                color: lineMeta.textOnColor,
                              }}
                            >
                              <TrainFront className="h-2.5 w-2.5" />
                              {stCode} {live.origin_station.name_th}
                            </span>
                          )}
                          <span className="font-semibold text-slate-700">
                            {live.commute_b
                              ? `A ${live.cost.one_way_minutes}น. · B ${live.commute_b.cost.one_way_minutes}น.`
                              : `${live.cost.one_way_minutes} นาที/เที่ยว`}
                          </span>
                          {rent && (
                            <span className="text-teal-700">
                              • เช่า ~฿{rent.median.toLocaleString()}/ด.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {live && (
                      <button
                        type="button"
                        onClick={() => {
                          onFocusListing(live);
                          onClose();
                        }}
                        className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        ดูแผนที่
                      </button>
                    )}
                  </div>
                  {sh.note && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-50/80 px-2.5 py-1.5 text-xs text-amber-900">
                      <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>{sh.note}</span>
                    </div>
                  )}
                </article>
              );
            })
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-400">
                <Heart className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-slate-800">
                {t('ยังไม่มีที่พักที่บันทึกไว้', 'No saved places yet')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {t(
                  'กดปุ่มรูปหัวใจ ❤️ บนการ์ดคอนโดหรืออพาร์ตเมนต์ที่สนใจ เพื่อเก็บไว้จดโน้ต เปรียบเทียบ และส่งลิงก์ให้เพื่อนช่วยดู',
                  'Tap the heart ❤️ on any condo or apartment card to save it, jot personal notes, compare, and share.'
                )}
              </p>
            </div>
          ) : (
            entries.map((entry) => {
              const live = liveById.get(entry.id);
              const lineMeta = getLineMeta(live?.origin_station.line_code || entry.line_code);
              const stCode = getStationShortCode(live?.origin_station.id || entry.station_id);
              const rent = live ? getListingRentRange(live) : null;
              const displayRent = rent?.median ?? entry.rent_median_thb;
              const priceLinks = live ? getRealPriceLinks(live) : null;
              const monthlyTotal = live
                ? live.monthly_total_thb ??
                  (displayRent
                    ? displayRent +
                      (live.commute_b
                        ? live.combined_monthly_commute_thb ?? 0
                        : live.cost.monthly_commute_thb)
                    : 0)
                : 0;

              return (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition hover:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold text-slate-900">
                        {getListingDisplayTitle(entry, lang)}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500">
                          {getPropertyTypeLabel(entry.property_type, lang)}
                        </span>
                        {entry.station_name_th && (
                          <span
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: lineMeta.color,
                              color: lineMeta.textOnColor,
                            }}
                          >
                            <TrainFront className="h-2.5 w-2.5" />
                            {stCode && <span className="font-mono">{stCode}</span>}
                            {live
                              ? getStationDisplayName(live.origin_station, lang)
                              : entry.station_name_th}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemove(entry.id)}
                      title="ลบออกจากที่บันทึกไว้"
                      aria-label={`ลบ ${entry.title_th}`}
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Live Commute + Cost Strip */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] tabular-nums">
                    {live ? (
                      <>
                        <div className="flex items-center gap-1.5 font-bold text-slate-800">
                          <Clock className="h-3.5 w-3.5 text-indigo-500" />
                          {live.commute_b ? (
                            <span>
                              A {live.cost.one_way_minutes} น. · B {live.commute_b.cost.one_way_minutes} น.
                            </span>
                          ) : (
                            <span>{live.cost.one_way_minutes} นาที/เที่ยว</span>
                          )}
                        </div>
                        <div className="text-right">
                          {monthlyTotal > 0 ? (
                            <span className="font-extrabold text-indigo-700">
                              รวม ~฿{monthlyTotal.toLocaleString()}/ด.
                            </span>
                          ) : displayRent ? (
                            <span className="font-bold text-teal-700">
                              เช่า ~฿{displayRent.toLocaleString()}/ด.
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-600">
                              เดินทาง ฿
                              {(live.commute_b
                                ? live.combined_monthly_commute_thb ?? 0
                                : live.cost.monthly_commute_thb
                              ).toLocaleString()}
                              /ด.
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="text-slate-500">
                          {displayRent
                            ? `ค่าเช่าอ้างอิง ~฿${displayRent.toLocaleString()}/ด.`
                            : 'อยู่นอกเงื่อนไขการค้นหาปัจจุบัน'}
                        </span>
                        <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          {isDualMode ? 'นอกระยะ 2 จุดหมาย' : 'นอกตัวกรอง'}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Personal Note Input */}
                  <div className="mt-2.5">
                    <div className="relative">
                      <StickyNote className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-amber-500" />
                      <input
                        type="text"
                        value={entry.note}
                        maxLength={MAX_SHORTLIST_NOTE_CHARS}
                        onChange={(e) => onUpdateNote(entry.id, e.target.value)}
                        placeholder={t(
                          'จดโน้ตส่วนตัว เช่น นัดดูห้องเสาร์นี้, ค่าไฟ 7 บ., เลี้ยงสัตว์ได้...',
                          'Add a note (e.g. viewing Sat 2pm, pet-friendly, 7 THB/unit elec)...'
                        )}
                        className="w-full rounded-xl border border-slate-200 bg-amber-50/40 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-amber-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/20"
                      />
                    </div>
                  </div>

                  {/* Quick Links Row */}
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex items-center gap-1.5">
                      {priceLinks ? (
                        <a
                          href={priceLinks.primary.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          {priceLinks.primary.compactLabel}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : entry.listing_url ? (
                        <a
                          href={entry.listing_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          ดูประกาศ
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}

                      <a
                        href={buildGoogleMapsUrl({
                          title_th: entry.title_th,
                          lat: entry.lat,
                          lng: entry.lng,
                        } as ListingResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="เปิดบน Google Maps"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <MapPin className="h-3 w-3" />
                        Maps
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onFocusListing(live ?? entry);
                        onClose();
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      ดูบนแผนที่
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Sticky Footer Actions */}
        {(entries.length > 0 || showingShared) && (
          <div className="space-y-2 border-t border-slate-200 bg-white px-4 py-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={comparableIds.length < 2}
                onClick={() => {
                  onCompareSaved(comparableIds);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Scale className="h-3.5 w-3.5" />
                {t(`เทียบ (${Math.min(comparableIds.length, 3)} แห่ง)`, `Compare (${Math.min(comparableIds.length, 3)})`)}
              </button>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {t('คัดลอกลิงก์แล้ว!', 'Link copied!')}
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" />
                    {t('แชร์ Shortlist', 'Share Shortlist')}
                  </>
                )}
              </button>
            </div>

            {!showingShared && entries.length > 1 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClearAll}
                  className="text-[11px] font-medium text-slate-400 transition hover:text-rose-600"
                >
                  ล้างรายการที่บันทึกทั้งหมด
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
