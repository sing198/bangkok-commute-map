import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  ExternalLink,
  Footprints,
  Link2,
  MapPin,
  MessageSquarePlus,
  ShieldCheck,
  TrainFront,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  OPERATOR_LABEL,
  type CompareResponse,
  type ListingResult,
  type OperatorCode,
} from '../types/commute';
import { buildGoogleMapsUrl, getRealPriceLinks } from '../utils/externalLinks';
import {
  getListingDisplayTitle,
  getStationDisplayName,
  pickText,
  useI18n,
} from '../utils/i18n';
import {
  formatRentSnapshotDate,
  getListingRentRange,
  type ListingRentRange,
} from '../utils/rentPricing';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';

interface CompareModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  data: CompareResponse | null;
  onClose: () => void;
  onSharePrice: (listing: ListingResult, rentTHB: number) => void;
  useSelectedRoutes?: boolean;
  onChangeUseSelectedRoutes?: (enabled: boolean) => void;
  onShare?: () => void;
  shareStatus?: 'idle' | 'copied' | 'failed';
}

type RentOverride = { kind: 'manual'; amount: string } | { kind: 'station'; range: ListingRentRange };

const OPERATOR_LABEL_EN: Record<OperatorCode, string> = {
  BTS: 'BTS',
  BTS_GOLD: 'BTS Gold',
  MRT: 'MRT',
  MRT_YL: 'MRT Yellow',
  MRT_PK: 'MRT Pink',
  ARL: 'ARL',
  SRT_RED: 'SRT Red',
};

function formatDistanceLabel(meters: number, lang: 'th' | 'en'): string {
  if (meters >= 1000) {
    const km = (meters / 1000).toFixed(1).replace(/\.0$/, '');
    return lang === 'en' ? `${km} km` : `${km} กม.`;
  }
  return lang === 'en' ? `${meters} m` : `${meters} ม.`;
}

export function CompareModal({
  open,
  loading,
  error,
  data,
  onClose,
  onSharePrice,
  useSelectedRoutes = true,
  onChangeUseSelectedRoutes,
  onShare,
  shareStatus = 'idle',
}: CompareModalProps) {
  const { lang, t } = useI18n();
  const [rentOverrides, setRentOverrides] = useState<Record<string, RentOverride | undefined>>({});
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  if (!open) return null;

  const isDualMode = Boolean(data?.office_b || data?.items.some((it) => Boolean(it.commute_b)));

  const computed = (data?.items ?? []).map((item) => {
    const buildingRent = getListingRentRange(item);
    const override = rentOverrides[item.id];
    const reference = override?.kind === 'station' ? override.range : buildingRent;
    const amount = override?.kind === 'manual' ? override.amount : reference?.median.toString() ?? '';
    const parsedRent = Number(amount);
    const rent = Number.isSafeInteger(parsedRent) && parsedRent > 0 ? parsedRent : 0;
    const rentKind = override?.kind ?? (item.price_status === 'verified' ? 'verified' : 'market');
    const isEstimate = rentKind === 'market' || rentKind === 'station';
    const monthlyCommute = item.commute_b
      ? item.combined_monthly_commute_thb ??
        item.cost.monthly_commute_thb + item.commute_b.cost.monthly_commute_thb
      : item.cost.monthly_commute_thb;
    const monthlyHours = item.commute_b
      ? Math.round((item.cost.monthly_commute_hours + item.commute_b.cost.monthly_commute_hours) * 10) / 10
      : item.cost.monthly_commute_hours;
    const effectiveMinutes = item.commute_b
      ? Math.max(item.cost.one_way_minutes, item.commute_b.cost.one_way_minutes)
      : item.cost.one_way_minutes;
    const walkScore = item.amenities?.score ?? 0;
    const total = rent > 0 ? rent + monthlyCommute : 0;
    return {
      item,
      buildingRent,
      reference,
      override,
      amount,
      rent,
      rentKind,
      isEstimate,
      monthlyCommute,
      monthlyHours,
      effectiveMinutes,
      walkScore,
      total,
    };
  });

  const allHaveRent = computed.length > 0 && computed.every((c) => c.rent > 0);
  const hasEstimate = computed.some((c) => c.rent > 0 && c.isEstimate);
  const maxTotal = allHaveRent ? Math.max(...computed.map((c) => c.total)) : 1;
  const minTotal = allHaveRent ? Math.min(...computed.map((c) => c.total)) : 0;
  const totalDifference = allHaveRent ? maxTotal - minTotal : 0;

  const maxCommuteCost =
    computed.length > 0 ? Math.max(...computed.map((c) => c.monthlyCommute), 1) : 1;
  const minCommuteCost =
    computed.length > 0 ? Math.min(...computed.map((c) => c.monthlyCommute)) : 0;
  const maxCommuteSavings =
    computed.length > 0
      ? Math.max(...computed.map((c) => c.monthlyCommute)) - minCommuteCost
      : 0;

  const maxHours =
    computed.length > 0 ? Math.max(...computed.map((c) => c.monthlyHours), 1) : 1;
  const minHours =
    computed.length > 0 ? Math.min(...computed.map((c) => c.monthlyHours)) : 0;
  const computedHoursSaved = Math.round((maxHours - minHours) * 10) / 10;
  const minEffectiveMinutes =
    computed.length > 0 ? Math.min(...computed.map((c) => c.effectiveMinutes)) : 0;

  const walkScores = computed.map((c) => c.walkScore).filter((s) => s > 0);
  const maxWalkScore = walkScores.length >= 2 ? Math.max(...walkScores) : 0;
  const minWalkScore = walkScores.length >= 2 ? Math.min(...walkScores) : 0;
  const hasWalkScoreDiff = maxWalkScore > minWalkScore;

  const hasTotalDiff = allHaveRent && totalDifference > 0;
  const hasCommuteCostDiff = !allHaveRent && maxCommuteSavings > 0;
  const hasTimeDiff = computedHoursSaved > 0 || Boolean(data && data.summary.max_monthly_hours_saved > 0);
  const hoursSavedDisplay = data?.summary.max_monthly_hours_saved ?? computedHoursSaved;

  const formatOp = (op: OperatorCode) =>
    lang === 'en' ? OPERATOR_LABEL_EN[op] || op : OPERATOR_LABEL[op] || op;

  const formatRouteLegs = (
    legs: ListingResult['route']['legs'] | undefined,
    mode: 'walk' | 'win'
  ) => {
    if (legs && legs.length > 0) {
      return legs.map((l) => `${formatOp(l.operator)} (฿${l.fare_thb})`).join(' → ');
    }
    return mode === 'walk'
      ? t('เดินถึงโดยตรง', 'Direct walk')
      : t('วินฯ ถึงโดยตรง', 'Direct motorbike');
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-title"
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <header className="border-b border-slate-200 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="compare-title" className="text-base font-bold text-slate-900 sm:text-lg">
                {t('เปรียบเทียบที่พัก', 'Compare Listings')}
              </h2>
              {isDualMode && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">
                  <Users className="h-3 w-3" />
                  {t('โหมด 2 คน (งาน A + B)', '2-Person Mode (Office A + B)')}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onShare && (
                <button
                  type="button"
                  onClick={onShare}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {shareStatus === 'copied' ? (
                    <Check aria-hidden="true" className="h-3.5 w-3.5" />
                  ) : (
                    <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {shareStatus === 'copied'
                    ? t('คัดลอกแล้ว', 'Copied')
                    : t('คัดลอกลิงก์', 'Copy link')}
                </button>
              )}
              <button
                ref={closeButton}
                type="button"
                onClick={onClose}
                aria-label={t('ปิดการเปรียบเทียบ', 'Close comparison')}
                className="grid h-11 w-11 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {onShare && (
            <div
              role="status"
              className={
                shareStatus === 'failed'
                  ? 'mt-1 text-right text-[11px] text-rose-700'
                  : 'sr-only'
              }
            >
              {shareStatus === 'copied' &&
                t('คัดลอกลิงก์การเปรียบเทียบแล้ว', 'Comparison link copied')}
              {shareStatus === 'failed' &&
                t(
                  'คัดลอกลิงก์ไม่ได้ ลองคัดลอกจากแถบที่อยู่',
                  'Could not copy link — try copying from the address bar'
                )}
            </div>
          )}
          {onChangeUseSelectedRoutes && (
            <div
              role="group"
              aria-label={t('ที่มาของเส้นทาง', 'Route source')}
              className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:max-w-sm"
            >
              {(
                [
                  [true, t('เส้นทางจากผลค้นหา', 'From search results')],
                  [false, t('คำนวณเส้นทางใหม่', 'Recalculate routes')],
                ] as const
              ).map(([selected, label]) => (
                <button
                  key={String(selected)}
                  type="button"
                  aria-pressed={useSelectedRoutes === selected}
                  onClick={() => onChangeUseSelectedRoutes(selected)}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold ${
                    useSelectedRoutes === selected
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6" aria-busy={loading}>
          {loading ? (
            <p role="status" className="py-12 text-center text-sm text-slate-500">
              {t('กำลังคำนวณเส้นทางและค่าเดินทาง…', 'Calculating routes and commute costs…')}
            </p>
          ) : error ? (
            <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
              {error}
            </p>
          ) : data && computed.length > 0 ? (
            <div className="space-y-4">
              <section className="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-3 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('ส่วนต่างระหว่างที่พัก', 'Trade-off Summary')}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {isDualMode
                      ? t(
                          `ไป-กลับ 2 คน · ${data.workdays} วัน/เดือน`,
                          `2 commuters round-trip · ${data.workdays} days/mo`
                        )
                      : t(
                          `ไป-กลับ ${data.workdays} วัน/เดือน`,
                          `Round-trip ${data.workdays} days/mo`
                        )}
                  </p>
                </div>
                <dl className="mt-1 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-slate-600">
                      {allHaveRent
                        ? hasEstimate
                          ? isDualMode
                            ? t('ยอดรวมประมาณ (2 คน)', 'Est. total diff (2P)')
                            : t('ยอดรวมประมาณ (ค่ากลาง)', 'Est. total diff (median)')
                          : isDualMode
                            ? t('ยอดรวมค่าเช่า + เดินทาง 2 คน', 'Rent + 2P commute diff')
                            : t('ยอดรวมค่าเช่าและเดินทาง', 'Rent + commute diff')
                        : isDualMode
                          ? t('ค่าเดินทางรวม 2 คน', 'Combined commute diff')
                          : t('ค่าเดินทาง', 'Commute cost diff')}
                    </dt>
                    <dd className="font-semibold text-emerald-800">
                      ฿{(allHaveRent ? totalDifference : maxCommuteSavings).toLocaleString()}
                      {t('/เดือน', '/mo')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-600">
                      {isDualMode
                        ? t('เวลาเดินทางรวม 2 คน', 'Combined commute time')
                        : t('เวลาเดินทาง', 'Commute time saved')}
                    </dt>
                    <dd className="font-semibold text-indigo-800">
                      {hoursSavedDisplay} {t('ชม./เดือน', 'hrs/mo')}
                    </dd>
                  </div>
                  {hasWalkScoreDiff && (
                    <div>
                      <dt className="text-slate-600">
                        {t('คะแนนทำเลรอบตึก', 'Walkability spread')}
                      </dt>
                      <dd className="font-semibold text-teal-800">
                        {minWalkScore}–{maxWalkScore}/100
                      </dd>
                    </div>
                  )}
                </dl>
                {!allHaveRent && (
                  <p className="mt-1 text-[11px] text-slate-600">
                    {t(
                      'เพิ่มค่าเช่าให้ครบเพื่อเปรียบเทียบยอดรวม',
                      'Enter rent for all listings to compare total monthly cost'
                    )}
                  </p>
                )}
              </section>

              {/* Side-by-Side Cards */}
              <div
                className={`grid gap-4 ${
                  computed.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'
                }`}
              >
                {computed.map(
                  ({
                    item,
                    buildingRent,
                    reference,
                    override,
                    amount,
                    rent,
                    rentKind,
                    isEstimate,
                    monthlyCommute,
                    monthlyHours,
                    effectiveMinutes,
                    walkScore,
                    total,
                  }) => {
                    const hasRent = rent > 0;
                    const hasRange =
                      isEstimate && reference !== null && reference.min < reference.max;
                    const snapshotDate = formatRentSnapshotDate(reference?.updatedAt);
                    const stationRent = item.station_rent_benchmark;
                    const isCheapestTotal = hasTotalDiff && total === minTotal;
                    const isCheapestCommute =
                      hasCommuteCostDiff && monthlyCommute === minCommuteCost;
                    const isFastest =
                      hasTimeDiff && effectiveMinutes === minEffectiveMinutes;
                    const isBestWalk = hasWalkScoreDiff && walkScore === maxWalkScore;
                    const isDirect = item.route.station_ids.length <= 1;
                    const displayTitle = getListingDisplayTitle(item, lang);

                    const highlightEmerald = isCheapestTotal || isCheapestCommute;
                    const highlightIndigo =
                      !highlightEmerald && !hasTotalDiff && !hasCommuteCostDiff && isFastest;

                    const rentPct = allHaveRent ? Math.round((rent / maxTotal) * 100) : 0;
                    const commutePct = allHaveRent
                      ? Math.round((monthlyCommute / maxTotal) * 100)
                      : Math.round((monthlyCommute / maxCommuteCost) * 100);
                    const hoursPct = Math.round((monthlyHours / maxHours) * 100);

                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col rounded-2xl border p-4 ${
                          highlightEmerald
                            ? 'border-emerald-400 bg-emerald-50/30 ring-1 ring-emerald-400/40'
                            : highlightIndigo
                              ? 'border-indigo-400 bg-indigo-50/30 ring-1 ring-indigo-400/40'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        {/* Winner Badges */}
                        <div className="mb-2 flex min-h-[24px] flex-wrap gap-1.5">
                          {isCheapestTotal && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <Award className="h-3 w-3" />
                              {hasEstimate
                                ? t('ยอดรวมประมาณต่ำสุด', 'Lowest Est. Total')
                                : t('ยอดรวมต่ำสุด', 'Lowest Total')}
                            </span>
                          )}
                          {isCheapestCommute && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <Award className="h-3 w-3" />
                              {isDualMode
                                ? t('เดินทาง 2 คนถูกสุด', 'Lowest 2P Commute')
                                : t('ค่าเดินทางถูกสุด', 'Lowest Commute')}
                            </span>
                          )}
                          {isFastest && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <Zap className="h-3 w-3" />
                              {isDualMode
                                ? t('สมดุลเร็วสุด (2 คน)', 'Best 2P Balance')
                                : t('เดินทางเร็วสุด', 'Fastest Commute')}
                            </span>
                          )}
                          {isBestWalk && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <Footprints className="h-3 w-3" />
                              {t(`ทำเลดีสุด (${walkScore})`, `Best Walk (${walkScore})`)}
                            </span>
                          )}
                        </div>

                        <h3 className="text-base font-bold text-slate-900">{displayTitle}</h3>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          {isDirect ? (
                            <span>
                              {isDualMode
                                ? t(
                                    `ใกล้จุดงาน A (~${item.home_access.distance_m} ม.)`,
                                    `Near Office A (~${item.home_access.distance_m} m)`
                                  )
                                : t(
                                    `ใกล้จุดทำงาน (~${item.home_access.distance_m} ม.)`,
                                    `Near workplace (~${item.home_access.distance_m} m)`
                                  )}
                            </span>
                          ) : (
                            (() => {
                              const lineMeta = getLineMeta(item.origin_station.line_code);
                              const stCode = getStationShortCode(item.origin_station.id);
                              return (
                                <>
                                  <span
                                    className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                                    style={{
                                      backgroundColor: lineMeta.color,
                                      color: lineMeta.textOnColor,
                                    }}
                                  >
                                    {stCode}
                                  </span>
                                  <span className="truncate font-medium text-slate-700">
                                    {getStationDisplayName(item.origin_station, lang)}
                                  </span>
                                  <span className="truncate text-[11px] text-slate-400">
                                    ({lang === 'en' ? lineMeta.shortLabelEN : lineMeta.shortLabelTH})
                                  </span>
                                </>
                              );
                            })()
                          )}
                        </div>

                        {/* 1-Click Direct Rental Page Links */}
                        {(() => {
                          const priceLinks = getRealPriceLinks(item);
                          return (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <a
                                href={priceLinks.primary.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition ${
                                  priceLinks.primary.tone === 'emerald'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                }`}
                              >
                                <ExternalLink className="h-3 w-3" />
                                {priceLinks.primary.compactLabel}
                              </a>
                              {priceLinks.secondary && (
                                <a
                                  href={priceLinks.secondary.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  {priceLinks.secondary.compactLabel}
                                </a>
                              )}
                              <a
                                href={buildGoogleMapsUrl(item)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                              >
                                <MapPin className="h-3 w-3" />
                                Maps
                              </a>
                            </div>
                          );
                        })()}

                        <div className="mt-3">
                          <label
                            htmlFor={`compare-rent-${item.id}`}
                            className="text-[11px] font-semibold text-slate-700"
                          >
                            {t('ค่าเช่าที่ใช้เทียบ (บาท/เดือน)', 'Monthly rent for comparison (THB)')}
                          </label>
                          <input
                            id={`compare-rent-${item.id}`}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={amount}
                            aria-describedby={hasRent ? `compare-rent-source-${item.id}` : undefined}
                            onChange={(e) => {
                              const nextAmount = e.currentTarget.value;
                              setRentOverrides((prev) => ({
                                ...prev,
                                [item.id]: { kind: 'manual', amount: nextAmount },
                              }));
                            }}
                            placeholder={t('กรอกค่าเช่าที่ทราบ', 'Enter known monthly rent')}
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 placeholder:text-xs placeholder:font-normal placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                          {hasRent && (
                            <p
                              id={`compare-rent-source-${item.id}`}
                              className="mt-1 text-[11px] leading-relaxed text-slate-600"
                            >
                              {rentKind === 'verified' && (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <ShieldCheck className="h-3 w-3" />
                                  {reference?.source} (
                                  {t(
                                    `${item.verified_report_count} รายงาน`,
                                    `${item.verified_report_count} reports`
                                  )}
                                  )
                                </span>
                              )}
                              {rentKind === 'market' &&
                                t(
                                  `ค่าเช่าอ้างอิงรายตึก · ${reference?.source}`,
                                  `Building reference · ${reference?.source}`
                                )}
                              {rentKind === 'station' &&
                                t(
                                  `ค่าเช่าอ้างอิงรอบสถานี · ${reference?.source}`,
                                  `Station reference · ${reference?.source}`
                                )}
                              {rentKind === 'manual' && t('ราคาที่กรอกเอง', 'Custom rent')}
                              {rentKind !== 'manual' &&
                                snapshotDate &&
                                t(` · ข้อมูล ณ ${snapshotDate}`, ` · as of ${snapshotDate}`)}
                              {hasRange && (
                                <span className="block">
                                  {t('ช่วงค่าเช่า', 'Rent range')} ฿
                                  {reference.min.toLocaleString()}–฿
                                  {reference.max.toLocaleString()}
                                </span>
                              )}
                            </p>
                          )}
                          <div className="flex flex-col items-start gap-1">
                            {buildingRent && override && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRentOverrides((prev) => ({ ...prev, [item.id]: undefined }))
                                }
                                className="mt-1 text-left text-[11px] font-semibold text-teal-700 hover:underline"
                              >
                                {t(
                                  `ใช้ค่าเช่าจาก ${buildingRent.source} ฿${buildingRent.median.toLocaleString()}`,
                                  `Use ${buildingRent.source} rent ฿${buildingRent.median.toLocaleString()}`
                                )}
                              </button>
                            )}
                            {!buildingRent &&
                              !hasRent &&
                              stationRent &&
                              stationRent.median_monthly_thb > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const median = stationRent.median_monthly_thb;
                                    const range = {
                                      min:
                                        stationRent.p25_monthly_thb > 0
                                          ? Math.min(stationRent.p25_monthly_thb, median)
                                          : median,
                                      median,
                                      max: Math.max(stationRent.p75_monthly_thb, median),
                                      source: `${stationRent.source} · ${getStationDisplayName(item.origin_station, lang)}`,
                                      updatedAt: stationRent.snapshot_date,
                                    };
                                    setRentOverrides((prev) => ({
                                      ...prev,
                                      [item.id]: { kind: 'station', range },
                                    }));
                                  }}
                                  className="mt-1 text-left text-[11px] font-semibold text-sky-700 hover:underline"
                                >
                                  {t(
                                    `ใช้ค่าเช่าอ้างอิงรอบสถานี ~฿${stationRent.median_monthly_thb.toLocaleString()}`,
                                    `Use station median ~฿${stationRent.median_monthly_thb.toLocaleString()}`
                                  )}
                                </button>
                              )}
                            {rentKind === 'manual' &&
                              rent >= 1500 &&
                              rent <= 500000 &&
                              rent !== item.monthly_rent_thb && (
                                <button
                                  type="button"
                                  onClick={() => onSharePrice(item, rent)}
                                  className="mt-1 inline-flex items-center gap-1 text-left text-[11px] font-semibold text-emerald-700 hover:underline"
                                >
                                  <MessageSquarePlus className="h-3 w-3 shrink-0" />
                                  {t(
                                    `แจ้งค่าเช่าที่กรอก ฿${rent.toLocaleString()}`,
                                    `Share rent ฿${rent.toLocaleString()}`
                                  )}
                                </button>
                              )}
                          </div>
                        </div>

                        <div className="mt-3 rounded-xl bg-slate-900 px-4 py-3 text-white">
                          <div className="text-[11px] text-slate-300">
                            {hasRent
                              ? isEstimate
                                ? isDualMode
                                  ? t(
                                      'เช่า + เดินทาง 2 คนโดยประมาณ / เดือน',
                                      'Est. rent + 2P commute / mo'
                                    )
                                  : t(
                                      'เช่า + เดินทางโดยประมาณ / เดือน',
                                      'Est. rent + commute / mo'
                                    )
                                : isDualMode
                                  ? t('เช่า + เดินทาง 2 คน / เดือน', 'Rent + 2P commute / mo')
                                  : t('เช่า + เดินทาง / เดือน', 'Rent + commute / mo')
                              : isDualMode
                                ? t('ค่าเดินทางรวม 2 คน / เดือน', 'Combined 2P commute / mo')
                                : t('ค่าเดินทาง / เดือน', 'Monthly commute')}
                          </div>
                          <div className="text-2xl font-extrabold">
                            {hasRent && isEstimate ? '~' : ''}฿
                            {(hasRent ? total : monthlyCommute).toLocaleString()}
                          </div>
                          {hasRange && (
                            <div className="mt-1 text-[11px] text-slate-300">
                              {t('ช่วงยอดรวม', 'Total range')} ฿
                              {(reference.min + monthlyCommute).toLocaleString()}–฿
                              {(reference.max + monthlyCommute).toLocaleString()}
                            </div>
                          )}
                        </div>

                        {/* Cost Bar */}
                        <div className="mt-3.5 space-y-1.5">
                          {allHaveRent ? (
                            <>
                              <div className="flex justify-between text-xs">
                                <span className="text-slate-600">
                                  {isEstimate
                                    ? isDualMode
                                      ? t('ค่าเช่าอ้างอิง + เดินทาง 2 คน', 'Est. rent + 2P commute')
                                      : t('ค่าเช่าอ้างอิง + ค่าเดินทาง', 'Est. rent + commute')
                                    : isDualMode
                                      ? t('ค่าเช่า + เดินทาง 2 คน', 'Rent + 2P commute')
                                      : t('ค่าเช่า + ค่าเดินทาง', 'Rent + commute')}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  ฿{rent.toLocaleString()} + ฿{monthlyCommute.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                                <div style={{ width: `${rentPct}%` }} className="bg-indigo-500" />
                                <div
                                  style={{ width: `${commutePct}%` }}
                                  className="bg-amber-400"
                                />
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex justify-between text-xs">
                                <span className="text-slate-600">
                                  {isDualMode
                                    ? t('ค่าเดินทางรวม 2 คน / เดือน', '2P commute / mo')
                                    : t('ค่าเดินทาง / เดือน', 'Commute / mo')}
                                </span>
                                <span className="font-semibold text-amber-700">
                                  ฿{monthlyCommute.toLocaleString()}
                                </span>
                              </div>
                              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  style={{ width: `${commutePct}%` }}
                                  className="h-full rounded-full bg-amber-400"
                                />
                              </div>
                            </>
                          )}
                        </div>

                        {/* Monthly Commute Hours Bar */}
                        <div className="mt-3.5 space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="flex items-center gap-1 text-slate-600">
                              <Clock className="h-3.5 w-3.5" />
                              {isDualMode
                                ? t('เวลาเดินทางรวม 2 คน/เดือน', 'Combined commute hrs/mo')
                                : t('เวลาเดินทางรวม/เดือน', 'Monthly commute time')}
                            </span>
                            <span className="font-bold text-slate-900">
                              {monthlyHours} {t('ชม.', 'hrs')}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              style={{ width: `${hoursPct}%` }}
                              className="h-full rounded-full bg-rose-500"
                            />
                          </div>
                        </div>

                        {/* Walkability / OSM Amenities Snapshot */}
                        {item.amenities && item.amenities.score > 0 && (
                          <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                <Footprints className="h-3.5 w-3.5 text-teal-600" />
                                {t('คะแนนทำเลรอบตึก', 'Walkability Score')}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                  item.amenities.score >= 80
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : item.amenities.score >= 60
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {item.amenities.score}/100
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] text-slate-600">
                              {item.amenities.conv_m ? (
                                <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                                  🏪 {pickText(lang, item.amenities.conv_th, item.amenities.conv_en) || '7-11'}{' '}
                                  {formatDistanceLabel(item.amenities.conv_m, lang)}
                                </span>
                              ) : null}
                              {item.amenities.mall_m && item.amenities.mall_m <= 2000 ? (
                                <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                                  🛍️ {pickText(lang, item.amenities.mall_th, item.amenities.mall_en) || t('ห้าง', 'Mall')}{' '}
                                  {formatDistanceLabel(item.amenities.mall_m, lang)}
                                </span>
                              ) : null}
                              {item.amenities.park_m && item.amenities.park_m <= 2000 ? (
                                <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                                  🌳 {formatDistanceLabel(item.amenities.park_m, lang)}
                                </span>
                              ) : null}
                              {item.amenities.hosp_m && item.amenities.hosp_m <= 2500 ? (
                                <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                                  🏥 {formatDistanceLabel(item.amenities.hosp_m, lang)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        )}

                        {/* Dual-Mode Person A & B Breakdown vs Single-Mode Detail Rows */}
                        {item.commute_b ? (
                          <div className="mt-3.5 space-y-2 border-t border-slate-200 pt-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-700">
                                {t('สมดุลเวลา 2 คน', '2-Person Balance')}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                  (item.commute_time_diff_minutes ?? 0) <= 5
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {(item.commute_time_diff_minutes ?? 0) <= 5
                                  ? t('สมดุลพอดี!', 'Balanced!')
                                  : t(
                                      `ต่างกัน ${item.commute_time_diff_minutes} นาที`,
                                      `Gap ${item.commute_time_diff_minutes} min`
                                    )}
                              </span>
                            </div>

                            {/* Person A Leg */}
                            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
                                  <span className="inline-grid h-4 w-4 place-items-center rounded-full bg-indigo-600 text-[10px] text-white">
                                    A
                                  </span>
                                  {t('คนที่ 1 (งาน A)', 'Person A')}
                                </span>
                                <span className="font-bold text-slate-900">
                                  {item.cost.one_way_minutes} {t('นาที', 'min')} · ฿
                                  {item.cost.monthly_commute_thb.toLocaleString()}
                                  {t('/ด.', '/mo')}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span className="truncate">
                                  {formatRouteLegs(item.route.legs, item.home_access.mode)}
                                </span>
                                <span className="shrink-0">
                                  {item.home_access.mode === 'walk'
                                    ? t(
                                        `เดิน ${item.home_access.distance_m} ม.`,
                                        `Walk ${item.home_access.distance_m}m`
                                      )
                                    : t(
                                        `วินฯ ${item.home_access.distance_m} ม.`,
                                        `Win ${item.home_access.distance_m}m`
                                      )}
                                </span>
                              </div>
                            </div>

                            {/* Person B Leg */}
                            <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 font-bold text-rose-800">
                                  <span className="inline-grid h-4 w-4 place-items-center rounded-full bg-rose-600 text-[10px] text-white">
                                    B
                                  </span>
                                  {t('คนที่ 2 (งาน B)', 'Person B')}
                                </span>
                                <span className="font-bold text-slate-900">
                                  {item.commute_b.cost.one_way_minutes} {t('นาที', 'min')} · ฿
                                  {item.commute_b.cost.monthly_commute_thb.toLocaleString()}
                                  {t('/ด.', '/mo')}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span className="truncate">
                                  {formatRouteLegs(
                                    item.commute_b.route.legs,
                                    item.commute_b.home_access.mode
                                  )}
                                </span>
                                <span className="shrink-0">
                                  {item.commute_b.home_access.mode === 'walk'
                                    ? t(
                                        `เดิน ${item.commute_b.home_access.distance_m} ม.`,
                                        `Walk ${item.commute_b.home_access.distance_m}m`
                                      )
                                    : t(
                                        `วินฯ ${item.commute_b.home_access.distance_m} ม.`,
                                        `Win ${item.commute_b.home_access.distance_m}m`
                                      )}
                                </span>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <dl className="mt-3.5 space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600">
                            <div className="flex justify-between">
                              <dt>{t('เวลาเดินทางขาเดียว', 'One-way commute')}</dt>
                              <dd className="font-semibold text-slate-900">
                                {item.cost.one_way_minutes} {t('นาที', 'min')}
                              </dd>
                            </div>
                            <div className="flex justify-between">
                              <dt>{t('ค่ารถไฟฟ้า/เที่ยว', 'Rail fare / trip')}</dt>
                              <dd className="font-semibold text-slate-900">
                                ฿{item.cost.one_way_fare_thb}
                              </dd>
                            </div>
                            <div className="flex justify-between">
                              <dt>
                                {isDirect
                                  ? t('ระยะตรงถึงออฟฟิศ', 'Direct distance')
                                  : t('เข้าสถานี (ถนนจริง)', 'To station (street)')}
                              </dt>
                              <dd className="font-semibold text-slate-900">
                                {item.home_access.mode === 'walk'
                                  ? t(
                                      `เดิน ${item.home_access.distance_m} ม.`,
                                      `Walk ${item.home_access.distance_m} m`
                                    )
                                  : t(
                                      `วินฯ ${item.home_access.distance_m} ม. (+฿${item.home_access.one_way_cost_thb})`,
                                      `Motorbike ${item.home_access.distance_m} m (+฿${item.home_access.one_way_cost_thb})`
                                    )}
                              </dd>
                            </div>
                            {!isDirect && item.office_access.one_way_cost_thb > 0 && (
                              <div className="flex justify-between">
                                <dt>{t('ต่อถึงออฟฟิศ (ปลายทาง)', 'Station to office')}</dt>
                                <dd className="font-semibold text-amber-700">
                                  {t(
                                    `วินฯ ~${item.office_access.distance_m} ม. (+฿${item.office_access.one_way_cost_thb})`,
                                    `Motorbike ~${item.office_access.distance_m} m (+฿${item.office_access.one_way_cost_thb})`
                                  )}
                                </dd>
                              </div>
                            )}
                            <div className="flex justify-between gap-2">
                              <dt className="flex shrink-0 items-center gap-1">
                                <TrainFront className="h-3.5 w-3.5" />
                                {t('เส้นทาง', 'Route')}
                              </dt>
                              <dd className="text-right font-semibold text-slate-900">
                                {formatRouteLegs(item.route.legs, item.home_access.mode)}
                              </dd>
                            </div>
                          </dl>
                        )}
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
