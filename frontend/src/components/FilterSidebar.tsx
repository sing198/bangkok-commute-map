import { useState, type CSSProperties } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Home,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Wallet,
  Zap,
} from 'lucide-react';
import type { PlaceResult } from '../api/places';
import {
  type NearestStation,
  type OfficePreset,
  type SearchFilters,
  type Station,
  type TelemetryInfo,
} from '../types/commute';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';
import { OfficeSearchBox } from './OfficeSearchBox';

interface FilterSidebarProps {
  presets: OfficePreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: OfficePreset) => void;
  selectedPlaceLabel: string | null;
  selectedStation: Station | null;
  stations: Station[];
  onSelectPlace: (place: PlaceResult) => void;
  onSelectStation: (station: Station) => void;
  filters: SearchFilters;
  onChangeFilters: (next: SearchFilters) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  nearestStations: NearestStation[];
  reachableCount: number;
  listingCount: number;
  telemetry: TelemetryInfo | null;
  loading: boolean;
  searchFailed: boolean;
}

const WORKDAY_OPTIONS = [
  { label: 'Hybrid 12 วัน', value: 12 },
  { label: '16 วัน', value: 16 },
  { label: 'เต็มเดือน 22 วัน', value: 22 },
];

export function FilterSidebar({
  presets,
  activePresetId,
  onSelectPreset,
  selectedPlaceLabel,
  selectedStation,
  stations,
  onSelectPlace,
  onSelectStation,
  filters,
  onChangeFilters,
  onResetFilters,
  hasActiveFilters,
  nearestStations,
  reachableCount,
  listingCount,
  telemetry,
  loading,
  searchFailed,
}: FilterSidebarProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const advancedCount =
    (filters.workdays !== 22 ? 1 : 0) +
    (filters.maxCommuteBudget > 0 ? 1 : 0) +
    (filters.walkMaxM !== 800 ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0);

  const nearest = nearestStations[0];
  const nearestMeta = nearest ? getLineMeta(nearest.station.line_code) : null;
  const nearestCode = nearest ? getStationShortCode(nearest.station.id) : '';

  const timeTone =
    filters.maxMinutes <= 20
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : filters.maxMinutes <= 35
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-orange-50 text-orange-700 border-orange-200';

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200/80 bg-white lg:w-[324px] lg:shrink-0">
      {/* Clean Minimal Brand Header */}
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
              <MapPin className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-[15px] font-bold tracking-tight text-slate-900">
                Bangkok Commute Map
              </h1>
              <p className="text-[11px] text-slate-500">
                หาที่พักตามเวลาเดินทางจริง &amp; ค่าเช่าจริง
              </p>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              title="รีเซ็ตตัวกรองทั้งหมด"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw className="h-3 w-3" />
              รีเซ็ต
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Core Controls */}
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {/* Step 1: Destination / Office Search + Quick Presets */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              1. จุดหมาย / ออฟฟิศ
            </span>
            <span className="text-[11px] text-slate-400">หรือคลิกบนแผนที่</span>
          </div>

          <OfficeSearchBox
            selectedLabel={selectedPlaceLabel}
            selectedStation={selectedStation}
            stations={stations}
            onSelectPlace={onSelectPlace}
            onSelectStation={onSelectStation}
          />

          {/* Compact 1-tap Popular Office Pills */}
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {presets.map((p) => {
                const active = activePresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPreset(p)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs shadow-indigo-500/25'
                        : 'border border-slate-200/90 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {p.name_th}
                  </button>
                );
              })}
            </div>
          )}

          {/* Subtle Nearest Station Summary */}
          {nearest && nearestMeta && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span className="shrink-0 text-slate-400">ใกล้สุด:</span>
              <span
                className="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  backgroundColor: nearestMeta.color,
                  color: nearestMeta.textOnColor,
                }}
              >
                {nearestCode}
              </span>
              <span className="truncate font-semibold text-slate-800">
                {nearest.station.name_th}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
                ~{Math.round(nearest.distance_m * 1.4)} ม.
              </span>
            </div>
          )}
        </section>

        <hr className="border-slate-100" />

        {/* Step 2: Property Type & Budgets */}
        <section className="space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            2. ที่พักและงบประมาณ
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Home className="h-3.5 w-3.5 text-indigo-500" />
              ประเภทที่พัก
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { value: 'all', label: 'ทั้งหมด' },
                  { value: 'condo', label: 'คอนโด' },
                  { value: 'apartment', label: 'อพาร์ตเมนต์' },
                ] as const
              ).map((opt) => {
                const active = filters.propertyType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (!active) onChangeFilters({ ...filters, propertyType: opt.value });
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="max-total-budget"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <Wallet className="h-3.5 w-3.5 text-teal-600" />
              งบรวมค่าเช่าและค่าเดินทาง
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 focus-within:border-teal-600 focus-within:ring-1 focus-within:ring-teal-600">
              <input
                id="max-total-budget"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                placeholder="ไม่จำกัด"
                aria-describedby="max-total-budget-description"
                value={filters.maxTotalBudget || ''}
                onChange={(e) => {
                  const input = e.currentTarget;
                  if (input.validity.badInput) return;
                  const amount = input.value === '' ? 0 : input.valueAsNumber;
                  if (Number.isSafeInteger(amount) && amount >= 0 && amount !== filters.maxTotalBudget) {
                    onChangeFilters({ ...filters, maxTotalBudget: amount });
                  }
                }}
                className="min-w-0 flex-1 py-1.5 text-sm tabular-nums text-slate-900 outline-none placeholder:text-slate-500"
              />
              <span className="shrink-0 text-[11px] text-slate-500">บาท/เดือน</span>
            </div>
            <p id="max-total-budget-description" className="mt-1 text-[11px] text-slate-500">
              คัดจากค่าเช่าที่ผู้เช่ายืนยันหรือราคากลางรายตึก รวมค่าเดินทาง {filters.workdays} วันเข้าออฟฟิศ
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="max-rent-budget"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Tag className="h-3.5 w-3.5 text-teal-600" />
                งบค่าเช่าสูงสุด
              </label>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  filters.maxRent > 0
                    ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                    : 'text-slate-500'
                }`}
              >
                {filters.maxRent === 0 ? 'ไม่จำกัด' : `≤ ฿${filters.maxRent.toLocaleString()}/ด.`}
              </span>
            </div>
            <input
              id="max-rent-budget"
              type="range"
              min={0}
              max={50000}
              step={2000}
              value={filters.maxRent}
              onChange={(e) => onChangeFilters({ ...filters, maxRent: Number(e.target.value) })}
              style={{ '--slider-accent': '#0d9488' } as CSSProperties}
              className="bkk-slider w-full"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>ไม่จำกัด</span>
              <span>฿10k</span>
              <span>฿25k</span>
              <span>฿50k</span>
            </div>
          </div>
        </section>

        <hr className="border-slate-100" />

        {/* Step 3: Max Commute Time */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              เวลาเดินทางสูงสุด
            </label>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${timeTone}`}
            >
              ≤ {filters.maxMinutes} นาที/เที่ยว
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={60}
            step={5}
            value={filters.maxMinutes}
            onChange={(e) =>
              onChangeFilters({ ...filters, maxMinutes: Number(e.target.value) })
            }
            style={{ '--slider-accent': '#4f46e5' } as CSSProperties}
            className="bkk-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>15 นาที</span>
            <span>35 นาที</span>
            <span>60 นาที</span>
          </div>
        </section>

        {/* Collapsible Advanced Filters */}
        <section className="rounded-2xl border border-slate-200/80 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition hover:bg-slate-100/70 rounded-2xl"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
              ตัวกรองขั้นสูง
              {advancedCount > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  {advancedCount}
                </span>
              )}
            </span>
            {advancedOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {advancedOpen && (
            <div className="space-y-4 border-t border-slate-200/70 px-3.5 py-3.5">
              {/* Workdays */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">วันเข้าออฟฟิศ / เดือน</span>
                  <span className="font-semibold text-slate-600">{filters.workdays} วัน</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {WORKDAY_OPTIONS.map((opt) => {
                    const active = filters.workdays === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeFilters({ ...filters, workdays: opt.value })}
                        className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Max Commute Budget */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="flex items-center gap-1 font-medium text-slate-700">
                    <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                    งบค่าเดินทางสูงสุด
                  </label>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {filters.maxCommuteBudget === 0
                      ? 'ไม่จำกัด'
                      : `≤ ฿${filters.maxCommuteBudget.toLocaleString()}/ด.`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4000}
                  step={250}
                  value={filters.maxCommuteBudget}
                  onChange={(e) =>
                    onChangeFilters({
                      ...filters,
                      maxCommuteBudget: Number(e.target.value),
                    })
                  }
                  style={{ '--slider-accent': '#059669' } as CSSProperties}
                  className="bkk-slider w-full"
                />
              </div>

              {/* Max Walk Distance */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="flex items-center gap-1 font-medium text-slate-700">
                    <Footprints className="h-3.5 w-3.5 text-slate-500" />
                    ระยะเดินถึงสถานี
                  </label>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {filters.walkMaxM} ม.
                  </span>
                </div>
                <input
                  type="range"
                  min={400}
                  max={1200}
                  step={100}
                  value={filters.walkMaxM}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, walkMaxM: Number(e.target.value) })
                  }
                  style={{ '--slider-accent': '#334155' } as CSSProperties}
                  className="bkk-slider w-full"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  เกิน {filters.walkMaxM} ม. คิดเป็นวินมอเตอร์ไซค์อัตโนมัติ
                </p>
              </div>

              {/* Verified Only Toggle */}
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 transition hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={filters.verifiedOnly}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, verifiedOnly: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                <span>เฉพาะราคาจริงจากผู้เช่ายืนยันแล้ว</span>
              </label>
            </div>
          )}
        </section>
      </div>

      {/* Clean Compact Footer + Subtle Telemetry Pill */}
      <div className="border-t border-slate-100 bg-slate-50/80 px-5 py-2.5 text-[11px] text-slate-600">
        {loading ? (
          <div role="status" className="flex items-center gap-2 text-slate-500">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
            <span>กำลังคำนวณเส้นทาง...</span>
          </div>
        ) : searchFailed ? (
          <div role="status" className="text-rose-700">ค้นหาที่พักไม่สำเร็จ</div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 tabular-nums">
              <span>
                <strong className="text-slate-900">{reachableCount}</strong> สถานี
              </span>
              <span className="text-slate-300">•</span>
              <span>
                <strong className="text-indigo-700">{listingCount.toLocaleString()}</strong> ที่พัก
              </span>
            </div>
            {telemetry && (
              <span
                title={`Redis Cache: ${telemetry.cacheStatus} • Query time: ${telemetry.queryTimeMs} ms`}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500"
              >
                <Zap
                  className={`h-2.5 w-2.5 ${
                    telemetry.cacheStatus === 'HIT' ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                />
                <span
                  className={
                    telemetry.cacheStatus === 'HIT'
                      ? 'font-semibold text-emerald-700'
                      : 'font-semibold text-amber-700'
                  }
                >
                  {telemetry.cacheStatus}
                </span>
                <span>{telemetry.queryTimeMs}ms</span>
              </span>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
