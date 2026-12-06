import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  ExternalLink,
  Link2,
  MapPin,
  MessageSquarePlus,
  ShieldCheck,
  TrainFront,
  X,
  Zap,
} from 'lucide-react';
import {
  OPERATOR_LABEL,
  type CompareResponse,
  type ListingResult,
} from '../types/commute';
import { buildGoogleMapsUrl, getRealPriceLinks } from '../utils/externalLinks';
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

  const computed = (data?.items ?? []).map((item) => {
    const buildingRent = getListingRentRange(item);
    const override = rentOverrides[item.id];
    const reference = override?.kind === 'station' ? override.range : buildingRent;
    const amount = override?.kind === 'manual' ? override.amount : reference?.median.toString() ?? '';
    const parsedRent = Number(amount);
    const rent = Number.isSafeInteger(parsedRent) && parsedRent > 0 ? parsedRent : 0;
    const rentKind = override?.kind ?? (item.price_status === 'verified' ? 'verified' : 'market');
    const isEstimate = rentKind === 'market' || rentKind === 'station';
    const monthlyCommute = item.cost.monthly_commute_thb;
    const total = rent > 0 ? rent + monthlyCommute : 0;
    return { item, buildingRent, reference, override, amount, rent, rentKind, isEstimate, total };
  });

  const allHaveRent = computed.length > 0 && computed.every((c) => c.rent > 0);
  const hasEstimate = computed.some((c) => c.rent > 0 && c.isEstimate);
  const maxTotal = allHaveRent
    ? Math.max(...computed.map((c) => c.total))
    : 1;
  const minTotal = allHaveRent
    ? Math.min(...computed.map((c) => c.total))
    : 0;
  const totalDifference = allHaveRent ? maxTotal - minTotal : 0;

  const maxCommuteCost = computed.length > 0
    ? Math.max(...computed.map((c) => c.item.cost.monthly_commute_thb), 1)
    : 1;
  const minCommuteCost = computed.length > 0
    ? Math.min(...computed.map((c) => c.item.cost.monthly_commute_thb))
    : 0;
  const maxCommuteSavings = computed.length > 0
    ? Math.max(...computed.map((c) => c.item.cost.monthly_commute_thb)) - minCommuteCost
    : 0;

  const maxHours = computed.length > 0
    ? Math.max(...computed.map((c) => c.item.cost.monthly_commute_hours), 1)
    : 1;
  const minOneWayMinutes = computed.length > 0
    ? Math.min(...computed.map((c) => c.item.cost.one_way_minutes))
    : 0;

  const hasTotalDiff = allHaveRent && totalDifference > 0;
  const hasCommuteCostDiff = !allHaveRent && maxCommuteSavings > 0;
  const hasTimeDiff = Boolean(data && data.summary.max_monthly_hours_saved > 0);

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
            <h2 id="compare-title" className="text-base font-bold text-slate-900 sm:text-lg">
              เปรียบเทียบที่พัก
            </h2>
            <div className="flex shrink-0 items-center gap-1">
              {onShare && (
                <button
                  type="button"
                  onClick={onShare}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {shareStatus === 'copied' ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Link2 aria-hidden="true" className="h-3.5 w-3.5" />}
                  {shareStatus === 'copied' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                </button>
              )}
              <button
                ref={closeButton}
                type="button"
                onClick={onClose}
                aria-label="ปิดการเปรียบเทียบ"
                className="grid h-11 w-11 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {onShare && (
            <div role="status" className={shareStatus === 'failed' ? 'mt-1 text-right text-[11px] text-rose-700' : 'sr-only'}>
              {shareStatus === 'copied' && 'คัดลอกลิงก์การเปรียบเทียบแล้ว'}
              {shareStatus === 'failed' && 'คัดลอกลิงก์ไม่ได้ ลองคัดลอกจากแถบที่อยู่'}
            </div>
          )}
          {onChangeUseSelectedRoutes && (
            <div role="group" aria-label="ที่มาของเส้นทาง" className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:max-w-sm">
              {([
                [true, 'เส้นทางจากผลค้นหา'],
                [false, 'คำนวณเส้นทางใหม่'],
              ] as const).map(([selected, label]) => (
                <button
                  key={label}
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
            <p role="status" className="py-12 text-center text-sm text-slate-500">กำลังคำนวณเส้นทางและค่าเดินทาง…</p>
          ) : error ? (
            <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
          ) : data && computed.length > 0 ? (
            <div className="space-y-4">
              <section className="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-3 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h3 className="text-sm font-bold text-slate-900">ส่วนต่างระหว่างที่พัก</h3>
                  <p className="text-[11px] text-slate-600">ไป-กลับ {data.workdays} วัน/เดือน</p>
                </div>
                <dl className="mt-1 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-600">
                      {allHaveRent ? (hasEstimate ? 'ยอดรวมประมาณ (ค่ากลาง)' : 'ยอดรวมค่าเช่าและเดินทาง') : 'ค่าเดินทาง'}
                    </dt>
                    <dd className="font-semibold text-emerald-800">
                      ฿{(allHaveRent ? totalDifference : maxCommuteSavings).toLocaleString()}/เดือน
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-600">เวลาเดินทาง</dt>
                    <dd className="font-semibold text-indigo-800">{data.summary.max_monthly_hours_saved} ชม./เดือน</dd>
                  </div>
                </dl>
                {!allHaveRent && (
                  <p className="mt-1 text-[11px] text-slate-600">เพิ่มค่าเช่าให้ครบเพื่อเปรียบเทียบยอดรวม</p>
                )}
              </section>

              {/* Side-by-Side Cards */}
              <div
                className={`grid gap-4 ${
                  computed.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'
                }`}
              >
                {computed.map(({ item, buildingRent, reference, override, amount, rent, rentKind, isEstimate, total }) => {
                  const hasRent = rent > 0;
                  const hasRange = isEstimate && reference !== null && reference.min < reference.max;
                  const snapshotDate = formatRentSnapshotDate(reference?.updatedAt);
                  const stationRent = item.station_rent_benchmark;
                  const isCheapestTotal = hasTotalDiff && total === minTotal;
                  const isCheapestCommute =
                    hasCommuteCostDiff &&
                    item.cost.monthly_commute_thb === minCommuteCost;
                  const isFastest =
                    hasTimeDiff && item.cost.one_way_minutes === minOneWayMinutes;
                  const isDirect = item.route.station_ids.length <= 1;

                  const highlightEmerald = isCheapestTotal || isCheapestCommute;
                  const highlightIndigo =
                    !highlightEmerald && !hasTotalDiff && !hasCommuteCostDiff && isFastest;

                  const rentPct = allHaveRent
                    ? Math.round((rent / maxTotal) * 100)
                    : 0;
                  const commutePct = allHaveRent
                    ? Math.round((item.cost.monthly_commute_thb / maxTotal) * 100)
                    : Math.round((item.cost.monthly_commute_thb / maxCommuteCost) * 100);
                  const hoursPct = Math.round(
                    (item.cost.monthly_commute_hours / maxHours) * 100
                  );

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
                            {hasEstimate ? 'ยอดรวมประมาณต่ำสุด' : 'ยอดรวมต่ำสุด'}
                          </span>
                        )}
                        {isCheapestCommute && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Award className="h-3 w-3" />
                            ค่าเดินทางถูกสุด
                          </span>
                        )}
                        {isFastest && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Zap className="h-3 w-3" />
                            เดินทางเร็วสุด
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-slate-900">{item.title_th}</h3>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        {isDirect ? (
                          <span>ใกล้จุดทำงาน (~{item.home_access.distance_m} ม.)</span>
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
                                  {item.origin_station.name_th}
                                </span>
                                <span className="truncate text-[11px] text-slate-400">
                                  ({lineMeta.shortLabelTH})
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
                        <label htmlFor={`compare-rent-${item.id}`} className="text-[11px] font-semibold text-slate-700">
                          ค่าเช่าที่ใช้เทียบ (บาท/เดือน)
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
                            setRentOverrides((prev) => ({ ...prev, [item.id]: { kind: 'manual', amount: nextAmount } }));
                          }}
                          placeholder="กรอกค่าเช่าที่ทราบ"
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 placeholder:text-xs placeholder:font-normal placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                        {hasRent && (
                          <p id={`compare-rent-source-${item.id}`} className="mt-1 text-[11px] leading-relaxed text-slate-600">
                            {rentKind === 'verified' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <ShieldCheck className="h-3 w-3" />
                                {reference?.source} ({item.verified_report_count} รายงาน)
                              </span>
                            )}
                            {rentKind === 'market' && `ค่าเช่าอ้างอิงรายตึก · ${reference?.source}`}
                            {rentKind === 'station' && `ค่าเช่าอ้างอิงรอบสถานี · ${reference?.source}`}
                            {rentKind === 'manual' && 'ราคาที่กรอกเอง'}
                            {rentKind !== 'manual' && snapshotDate && ` · ข้อมูล ณ ${snapshotDate}`}
                            {hasRange && (
                              <span className="block">ช่วงค่าเช่า ฿{reference.min.toLocaleString()}–฿{reference.max.toLocaleString()}</span>
                            )}
                          </p>
                        )}
                        <div className="flex flex-col items-start gap-1">
                          {buildingRent && override && (
                            <button
                              type="button"
                              onClick={() => setRentOverrides((prev) => ({ ...prev, [item.id]: undefined }))}
                              className="mt-1 text-left text-[11px] font-semibold text-teal-700 hover:underline"
                            >
                              ใช้ค่าเช่าจาก {buildingRent.source} ฿{buildingRent.median.toLocaleString()}
                            </button>
                          )}
                          {!buildingRent && !hasRent && stationRent && stationRent.median_monthly_thb > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const median = stationRent.median_monthly_thb;
                                const range = {
                                  min: stationRent.p25_monthly_thb > 0 ? Math.min(stationRent.p25_monthly_thb, median) : median,
                                  median,
                                  max: Math.max(stationRent.p75_monthly_thb, median),
                                  source: `${stationRent.source} · ${item.origin_station.name_th}`,
                                  updatedAt: stationRent.snapshot_date,
                                };
                                setRentOverrides((prev) => ({ ...prev, [item.id]: { kind: 'station', range } }));
                              }}
                              className="mt-1 text-left text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              ใช้ค่าเช่าอ้างอิงรอบสถานี ~฿{stationRent.median_monthly_thb.toLocaleString()}
                            </button>
                          )}
                          {rentKind === 'manual' && rent >= 1500 && rent <= 500000 && rent !== item.monthly_rent_thb && (
                            <button
                              type="button"
                              onClick={() => onSharePrice(item, rent)}
                              className="mt-1 inline-flex items-center gap-1 text-left text-[11px] font-semibold text-emerald-700 hover:underline"
                            >
                              <MessageSquarePlus className="h-3 w-3 shrink-0" />
                              แจ้งค่าเช่าที่กรอก ฿{rent.toLocaleString()}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl bg-slate-900 px-4 py-3 text-white">
                        <div className="text-[11px] text-slate-300">
                          {hasRent ? (isEstimate ? 'เช่า + เดินทางโดยประมาณ / เดือน' : 'เช่า + เดินทาง / เดือน') : 'ค่าเดินทาง / เดือน'}
                        </div>
                        <div className="text-2xl font-extrabold">
                          {hasRent && isEstimate ? '~' : ''}฿{(hasRent ? total : item.cost.monthly_commute_thb).toLocaleString()}
                        </div>
                        {hasRange && (
                          <div className="mt-1 text-[11px] text-slate-300">
                            ช่วงยอดรวม ฿{(reference.min + item.cost.monthly_commute_thb).toLocaleString()}–฿{(reference.max + item.cost.monthly_commute_thb).toLocaleString()}
                          </div>
                        )}
                      </div>

                      {/* Cost Bar */}
                      <div className="mt-3.5 space-y-1.5">
                        {allHaveRent ? (
                          <>
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-600">{isEstimate ? 'ค่าเช่าอ้างอิง + ค่าเดินทาง' : 'ค่าเช่า + ค่าเดินทาง'}</span>
                              <span className="font-semibold text-slate-900">
                                ฿{rent.toLocaleString()} + ฿
                                {item.cost.monthly_commute_thb.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                style={{ width: `${rentPct}%` }}
                                className="bg-indigo-500"
                              />
                              <div
                                style={{ width: `${commutePct}%` }}
                                className="bg-amber-400"
                              />
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-600">ค่าเดินทาง / เดือน</span>
                              <span className="font-semibold text-amber-700">
                                ฿{item.cost.monthly_commute_thb.toLocaleString()}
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
                            เวลาเดินทางรวม/เดือน
                          </span>
                          <span className="font-bold text-slate-900">
                            {item.cost.monthly_commute_hours} ชม.
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            style={{ width: `${hoursPct}%` }}
                            className="h-full rounded-full bg-rose-500"
                          />
                        </div>
                      </div>

                      {/* Detail rows */}
                      <dl className="mt-3.5 space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600">
                        <div className="flex justify-between">
                          <dt>เวลาเดินทางขาเดียว</dt>
                          <dd className="font-semibold text-slate-900">
                            {item.cost.one_way_minutes} นาที
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>ค่ารถไฟฟ้า/เที่ยว</dt>
                          <dd className="font-semibold text-slate-900">
                            ฿{item.cost.one_way_fare_thb}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>{isDirect ? 'ระยะตรงถึงออฟฟิศ' : 'เข้าสถานี (ถนนจริง)'}</dt>
                          <dd className="font-semibold text-slate-900">
                            {item.home_access.mode === 'walk'
                              ? `เดิน ${item.home_access.distance_m} ม.`
                              : `วินฯ ${item.home_access.distance_m} ม. (+฿${item.home_access.one_way_cost_thb})`}
                          </dd>
                        </div>
                        {!isDirect && item.office_access.one_way_cost_thb > 0 && (
                          <div className="flex justify-between">
                            <dt>ต่อถึงออฟฟิศ (ปลายทาง)</dt>
                            <dd className="font-semibold text-amber-700">
                              วินฯ ~{item.office_access.distance_m} ม. (+฿
                              {item.office_access.one_way_cost_thb})
                            </dd>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <dt className="flex items-center gap-1">
                            <TrainFront className="h-3.5 w-3.5" />
                            เส้นทาง
                          </dt>
                          <dd className="font-semibold text-slate-900">
                            {item.route.legs && item.route.legs.length > 0
                              ? item.route.legs
                                  .map(
                                    (l) =>
                                      `${OPERATOR_LABEL[l.operator] || l.operator} (฿${l.fare_thb})`
                                  )
                                  .join(' → ')
                              : item.home_access.mode === 'walk'
                                ? 'เดินถึงโดยตรง'
                                : 'วินฯ ถึงโดยตรง'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
