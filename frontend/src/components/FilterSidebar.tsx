import { useState, type CSSProperties } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Globe,
  Home,
  MapPin,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  Trees,
  User,
  Users,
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
import {
  getPresetDisplayName,
  getStationDisplayName,
  useI18n,
} from '../utils/i18n';
import { getLineMeta, getStationShortCode } from '../utils/transitLines';
import { OfficeSearchBox } from './OfficeSearchBox';

interface FilterSidebarProps {
  presets: OfficePreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: OfficePreset) => void;
  selectedPlaceLabel: string | null;
  selectedStation: Station | null;
  isDualMode: boolean;
  activeOfficeSlot: 'A' | 'B';
  onToggleDualMode: (enabled: boolean) => void;
  onChangeActiveOfficeSlot: (slot: 'A' | 'B') => void;
  onSwapOffices: () => void;
  officeALabel: string;
  officeBLabel: string;
  stations: Station[];
  onSelectPlace: (place: PlaceResult) => void;
  onSelectStation: (station: Station) => void;
  filters: SearchFilters;
  onChangeFilters: (next: SearchFilters) => void;
  onApplyQuickScenario: (scenario: 'fast20' | 'budget12k' | 'walkableCondo' | 'coupleHub') => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  nearestStations: NearestStation[];
  nearestStationsB: NearestStation[];
  reachableCount: number;
  listingCount: number;
  telemetry: TelemetryInfo | null;
  loading: boolean;
  searchFailed: boolean;
}

const WORKDAY_OPTIONS = [
  { labelTH: 'Hybrid 12 วัน', labelEN: 'Hybrid 12d', value: 12 },
  { labelTH: '16 วัน', labelEN: '16 days', value: 16 },
  { labelTH: 'เต็มเดือน 22 วัน', labelEN: 'Full 22d', value: 22 },
];

const SALARY_PRESETS_SINGLE = [25000, 35000, 50000, 80000, 120000];
const SALARY_PRESETS_DUAL = [50000, 70000, 100000, 150000, 200000];

const SALARY_RATIOS = [
  { pct: 0.25, labelTH: '25% สบายๆ', labelEN: '25% Safe' },
  { pct: 0.3, labelTH: '30% แนะนำ', labelEN: '30% Ideal' },
  { pct: 0.35, labelTH: '35% ทำเลดี', labelEN: '35% Prime' },
];

export function FilterSidebar({
  presets,
  activePresetId,
  onSelectPreset,
  selectedPlaceLabel,
  selectedStation,
  isDualMode,
  activeOfficeSlot,
  onToggleDualMode,
  onChangeActiveOfficeSlot,
  onSwapOffices,
  officeALabel,
  officeBLabel,
  stations,
  onSelectPlace,
  onSelectStation,
  filters,
  onChangeFilters,
  onApplyQuickScenario,
  onResetFilters,
  hasActiveFilters,
  nearestStations,
  nearestStationsB,
  reachableCount,
  listingCount,
  telemetry,
  loading,
  searchFailed,
}: FilterSidebarProps) {
  const { lang, setLang, t } = useI18n();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [salaryHelperOpen, setSalaryHelperOpen] = useState(false);
  const [salaryTHB, setSalaryTHB] = useState<number>(0);
  const [salaryRatio, setSalaryRatio] = useState<number>(0.3);

  const applySalaryBudget = (nextSalary: number, nextRatio: number) => {
    setSalaryTHB(nextSalary);
    setSalaryRatio(nextRatio);
    if (nextSalary <= 0) {
      onChangeFilters({ ...filters, maxTotalBudget: 0 });
      return;
    }
    const recommended = Math.max(3000, Math.round((nextSalary * nextRatio) / 500) * 500);
    onChangeFilters({ ...filters, maxTotalBudget: recommended });
  };

  const salaryPresets = isDualMode ? SALARY_PRESETS_DUAL : SALARY_PRESETS_SINGLE;
  const computedSalaryCap =
    salaryTHB > 0 ? Math.max(3000, Math.round((salaryTHB * salaryRatio) / 500) * 500) : 0;

  const advancedCount =
    (filters.workdays !== 22 ? 1 : 0) +
    (filters.maxCommuteBudget > 0 ? 1 : 0) +
    (filters.walkMaxM !== 800 ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0);

  const nearest = nearestStations[0];
  const nearestMeta = nearest ? getLineMeta(nearest.station.line_code) : null;
  const nearestCode = nearest ? getStationShortCode(nearest.station.id) : '';
  const nearestB = nearestStationsB[0];
  const nearestBMeta = nearestB ? getLineMeta(nearestB.station.line_code) : null;
  const nearestBCode = nearestB ? getStationShortCode(nearestB.station.id) : '';

  const timeTone =
    filters.maxMinutes <= 20
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : filters.maxMinutes <= 35
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-orange-50 text-orange-700 border-orange-200';

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200/80 bg-white lg:w-[324px] lg:shrink-0">
      {/* Clean Minimal Brand Header + TH/EN Switcher */}
      <div className="border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
              <MapPin className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[13.5px] font-bold tracking-tight text-slate-900">
                Bangkok Commute Map
              </h1>
              <p className="truncate text-[10.5px] text-slate-500">
                {t('หาที่พักตามเวลาเดินทางจริง & ค่าเช่าจริง', 'Real rail commute & market rent finder')}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* TH / EN Language Toggle */}
            <div
              role="group"
              aria-label="Language"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold"
            >
              <Globe className="ml-1 mr-0.5 h-3 w-3 text-slate-400" />
              <button
                type="button"
                onClick={() => setLang('th')}
                className={`rounded-md px-1.5 py-0.5 transition ${
                  lang === 'th'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                TH
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-1.5 py-0.5 transition ${
                  lang === 'en'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSalaryTHB(0);
                  onResetFilters();
                }}
                title={t('รีเซ็ตตัวกรองทั้งหมด', 'Reset all filters')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Core Controls */}
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {/* 1-Tap Friendly Quick Scenarios */}
        <section className="space-y-1.5">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Sparkles className="h-3 w-3 text-amber-500" />
            {t('เริ่มไวใน 1 คลิก', 'Quick Scenarios')}
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => onApplyQuickScenario('fast20')}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                filters.maxMinutes <= 20
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60'
              }`}
            >
              ⚡ {t('ถึงไว ≤20 น.', '≤20m Fast')}
            </button>
            <button
              type="button"
              onClick={() => onApplyQuickScenario('budget12k')}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                filters.maxTotalBudget > 0 && filters.maxTotalBudget <= 12000
                  ? 'border-teal-500 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-teal-300 hover:bg-teal-50/60'
              }`}
            >
              💸 {t('งบรวม ≤12k', 'Total ≤฿12k')}
            </button>
            <button
              type="button"
              onClick={() => onApplyQuickScenario('walkableCondo')}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                filters.propertyType === 'condo' && filters.walkMaxM <= 500
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
              }`}
            >
              🚶 {t('คอนโดเดิน ≤500 ม.', 'Walk ≤500m Condo')}
            </button>
            <button
              type="button"
              onClick={() => onApplyQuickScenario('coupleHub')}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                isDualMode
                  ? 'border-rose-400 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-rose-300 hover:bg-rose-50/60'
              }`}
            >
              💑 {t('คู่รัก สีลม+พระราม 9', 'Couple Silom+Rama9')}
            </button>
          </div>
        </section>

        {/* Step 1: Destination / Office Search + Dual Mode + Quick Presets */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t('1. จุดหมาย / ออฟฟิศ', '1. Office / Destination')}
            </span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onToggleDualMode(false)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                  !isDualMode
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <User className="h-3 w-3" />
                {t('1 คน', '1 Person')}
              </button>
              <button
                type="button"
                onClick={() => onToggleDualMode(true)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                  isDualMode
                    ? 'bg-gradient-to-r from-indigo-600 to-rose-500 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Users className="h-3 w-3" />
                {t('2 คน', '2 People')}
              </button>
            </div>
          </div>

          {/* Dual-Destination A/B Slot Selector */}
          {isDualMode && (
            <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-br from-indigo-50/50 via-white to-rose-50/50 p-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeActiveOfficeSlot('A')}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition ${
                    activeOfficeSlot === 'A'
                      ? 'border-indigo-500 bg-white shadow-xs ring-2 ring-indigo-500/15'
                      : 'border-transparent bg-white/60 hover:bg-white'
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-extrabold text-white">
                    A
                  </span>
                  <div className="min-w-0">
                    <div className="text-[9px] font-bold uppercase text-indigo-600">
                      {t('จุดหมาย A', 'Office A')}
                    </div>
                    <div className="truncate text-[11px] font-bold text-slate-800">
                      {officeALabel}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onSwapOffices}
                  title={t('สลับจุดหมาย A ↔ B', 'Swap Office A ↔ B')}
                  aria-label={t('สลับจุดหมาย A และ B', 'Swap Office A and B')}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onChangeActiveOfficeSlot('B')}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition ${
                    activeOfficeSlot === 'B'
                      ? 'border-rose-500 bg-white shadow-xs ring-2 ring-rose-500/15'
                      : 'border-transparent bg-white/60 hover:bg-white'
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-[10px] font-extrabold text-white">
                    B
                  </span>
                  <div className="min-w-0">
                    <div className="text-[9px] font-bold uppercase text-rose-600">
                      {t('จุดหมาย B', 'Office B')}
                    </div>
                    <div className="truncate text-[11px] font-bold text-slate-800">
                      {officeBLabel}
                    </div>
                  </div>
                </button>
              </div>
              <p className="mt-1.5 px-1 text-[10px] text-slate-500">
                {t('กำลังเลือก', 'Editing')}{' '}
                <strong className={activeOfficeSlot === 'A' ? 'text-indigo-700' : 'text-rose-600'}>
                  {t(`จุดหมาย ${activeOfficeSlot}`, `Office ${activeOfficeSlot}`)}
                </strong>{' '}
                {t(
                  '— ค้นหาด้านล่าง เลือกย่าน หรือคลิก/ลากหมุดบนแผนที่ได้ทั้ง 2 จุด',
                  '— search below, pick a hub, or drag either pin on the map'
                )}
              </p>
            </div>
          )}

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
                        ? isDualMode && activeOfficeSlot === 'B'
                          ? 'bg-rose-500 text-white shadow-xs shadow-rose-500/25'
                          : 'bg-indigo-600 text-white shadow-xs shadow-indigo-500/25'
                        : 'border border-slate-200/90 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {getPresetDisplayName(p, lang)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Subtle Nearest Station Summary (A, plus B when in Dual Mode) */}
          {nearest && nearestMeta && (
            <div className="space-y-1">
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
                <span className="shrink-0 font-semibold text-indigo-600">
                  {isDualMode ? t('ใกล้ A:', 'Near A:') : t('ใกล้สุด:', 'Nearest:')}
                </span>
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
                  {getStationDisplayName(nearest.station, lang)}
                </span>
                <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
                  ~{Math.round(nearest.distance_m * 1.4)} {t('ม.', 'm')}
                </span>
              </div>

              {isDualMode && nearestB && nearestBMeta && (
                <div className="flex items-center gap-2 rounded-xl bg-rose-50/60 px-3 py-1.5 text-[11px] text-slate-600">
                  <span className="shrink-0 font-semibold text-rose-600">
                    {t('ใกล้ B:', 'Near B:')}
                  </span>
                  <span
                    className="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                    style={{
                      backgroundColor: nearestBMeta.color,
                      color: nearestBMeta.textOnColor,
                    }}
                  >
                    {nearestBCode}
                  </span>
                  <span className="truncate font-semibold text-slate-800">
                    {getStationDisplayName(nearestB.station, lang)}
                  </span>
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
                    ~{Math.round(nearestB.distance_m * 1.4)} {t('ม.', 'm')}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        <hr className="border-slate-100" />

        {/* Step 2: Property Type & Budgets + 30% Salary Budget Helper */}
        <section className="space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {t('2. ที่พักและงบประมาณ', '2. Property & Budget')}
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Home className="h-3.5 w-3.5 text-indigo-500" />
              {t('ประเภทที่พัก', 'Property type')}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { value: 'all', label: t('ทั้งหมด', 'All') },
                  { value: 'condo', label: t('คอนโด', 'Condo') },
                  { value: 'apartment', label: t('อพาร์ตเมนต์', 'Apartment') },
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

          {/* 30% Salary Budget Helper */}
          <div className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/75 via-white to-emerald-50/50">
            <button
              type="button"
              onClick={() => setSalaryHelperOpen((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left transition hover:bg-teal-50/80"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                <Calculator className="h-3.5 w-3.5 text-teal-600" />
                {t('คำนวณงบจากเงินเดือน (กฎ 30%)', '30% Salary Budget Helper')}
              </span>
              {computedSalaryCap > 0 && filters.maxTotalBudget === computedSalaryCap ? (
                <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  ≤ ฿{computedSalaryCap.toLocaleString()}
                </span>
              ) : salaryHelperOpen ? (
                <ChevronUp className="h-4 w-4 text-teal-600" />
              ) : (
                <ChevronDown className="h-4 w-4 text-teal-600" />
              )}
            </button>

            {salaryHelperOpen && (
              <div className="space-y-2.5 border-t border-teal-100 px-3 py-2.5 text-xs">
                <div>
                  <label
                    htmlFor="salary-helper-input"
                    className="mb-1 block text-[11px] font-semibold text-slate-600"
                  >
                    {isDualMode
                      ? t('รายได้รวม 2 คน / เดือน', 'Combined monthly income (2 people)')
                      : t('เงินเดือน / เดือน', 'Monthly salary')}
                  </label>
                  <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-2.5 focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500">
                    <span className="text-xs font-bold text-teal-700">฿</span>
                    <input
                      id="salary-helper-input"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1000}
                      placeholder={isDualMode ? '80,000' : '40,000'}
                      value={salaryTHB || ''}
                      onChange={(e) => {
                        const val = e.currentTarget.value === '' ? 0 : Math.max(0, Math.round(e.currentTarget.valueAsNumber || 0));
                        applySalaryBudget(val, salaryRatio);
                      }}
                      className="min-w-0 flex-1 py-1.5 text-sm font-semibold tabular-nums text-slate-900 outline-none placeholder:text-slate-400"
                    />
                    {salaryTHB > 0 && (
                      <button
                        type="button"
                        onClick={() => applySalaryBudget(0, salaryRatio)}
                        className="text-[10px] font-semibold text-slate-400 hover:text-rose-600"
                      >
                        {t('ล้าง', 'Clear')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Salary Chips */}
                <div className="flex flex-wrap gap-1">
                  {salaryPresets.map((amt) => {
                    const active = salaryTHB === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => applySalaryBudget(amt, salaryRatio)}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums transition ${
                          active
                            ? 'bg-teal-600 text-white shadow-2xs'
                            : 'border border-teal-200/80 bg-white text-teal-800 hover:bg-teal-50'
                        }`}
                      >
                        ฿{amt / 1000}k
                      </button>
                    );
                  })}
                </div>

                {/* Comfort Ratio Tier */}
                <div className="grid grid-cols-3 gap-1">
                  {SALARY_RATIOS.map((r) => {
                    const active = salaryRatio === r.pct;
                    return (
                      <button
                        key={r.pct}
                        type="button"
                        onClick={() => applySalaryBudget(salaryTHB || (isDualMode ? 80000 : 40000), r.pct)}
                        className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold transition ${
                          active
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-teal-50'
                        }`}
                      >
                        {t(r.labelTH, r.labelEN)}
                      </button>
                    );
                  })}
                </div>

                {computedSalaryCap > 0 && (
                  <div className="rounded-xl bg-teal-600/10 px-2.5 py-1.5 text-[11px] text-teal-950">
                    {t('งบรวม (เช่า + เดินทาง) ที่แนะนำ:', 'Recommended total cap (rent + commute):')}{' '}
                    <strong className="font-extrabold text-teal-800 tabular-nums">
                      ≤ ฿{computedSalaryCap.toLocaleString()}{t('/ด.', '/mo')}
                    </strong>{' '}
                    <span className="text-[10px] text-teal-700">
                      ({t('กรองแผนที่ให้อัตโนมัติแล้ว', 'applied automatically')})
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="max-total-budget"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <Wallet className="h-3.5 w-3.5 text-teal-600" />
              {t('งบรวมค่าเช่าและค่าเดินทาง', 'Max total budget (rent + commute)')}
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 focus-within:border-teal-600 focus-within:ring-1 focus-within:ring-teal-600">
              <input
                id="max-total-budget"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                placeholder={t('ไม่จำกัด', 'Unlimited')}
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
              <span className="shrink-0 text-[11px] text-slate-500">
                {t('บาท/เดือน', 'THB/mo')}
              </span>
            </div>
            <p id="max-total-budget-description" className="mt-1 text-[11px] text-slate-500">
              {isDualMode
                ? t(
                    `คัดจากค่าเช่ารายตึก + ค่าเดินทางรวม 2 คน (${filters.workdays} วัน/เดือน)`,
                    `Building rent + combined commute for 2 people (${filters.workdays} days/mo)`
                  )
                : t(
                    `คัดจากค่าเช่าที่ผู้เช่ายืนยันหรือราคากลางรายตึก รวมค่าเดินทาง ${filters.workdays} วันเข้าออฟฟิศ`,
                    `Verified or building market rent + ${filters.workdays}-day rail/feeder commute`
                  )}
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="max-rent-budget"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Tag className="h-3.5 w-3.5 text-teal-600" />
                {t('งบค่าเช่าสูงสุด', 'Max monthly rent')}
              </label>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  filters.maxRent > 0
                    ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                    : 'text-slate-500'
                }`}
              >
                {filters.maxRent === 0
                  ? t('ไม่จำกัด', 'Any')
                  : `≤ ฿${filters.maxRent.toLocaleString()}${t('/ด.', '/mo')}`}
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
              style={
                {
                  '--slider-accent': '#0d9488',
                  '--slider-pct': `${(filters.maxRent / 50000) * 100}%`,
                } as CSSProperties
              }
              className="bkk-slider w-full"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>{t('ไม่จำกัด', 'Any')}</span>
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
              {isDualMode
                ? t('เวลาสูงสุด (ทั้งคู่ไม่เกิน)', 'Max commute (both ≤)')
                : t('เวลาเดินทางสูงสุด', 'Max commute time')}
            </label>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${timeTone}`}
            >
              ≤ {filters.maxMinutes} {t('นาที/เที่ยว', 'min/trip')}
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
            style={
              {
                '--slider-accent': '#4f46e5',
                '--slider-pct': `${((filters.maxMinutes - 15) / (60 - 15)) * 100}%`,
              } as CSSProperties
            }
            className="bkk-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>15 {t('นาที', 'min')}</span>
            <span>35 {t('นาที', 'min')}</span>
            <span>60 {t('นาที', 'min')}</span>
          </div>
        </section>

        {/* Walkability & Nearby OSM POI Quick Filters */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Footprints className="h-3.5 w-3.5 text-teal-600" />
              {t('ทำเลและสิ่งอำนวยความสะดวก', 'Walkability & Nearby POIs')}
            </span>
            {(filters.minWalkScore > 0 ||
              filters.maxConvM > 0 ||
              filters.maxMallM > 0 ||
              filters.maxParkM > 0) && (
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    minWalkScore: 0,
                    maxConvM: 0,
                    maxMallM: 0,
                    maxParkM: 0,
                  })
                }
                className="text-[10.5px] font-semibold text-slate-400 hover:text-rose-600"
              >
                {t('ล้าง', 'Clear')}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              aria-pressed={filters.minWalkScore >= 70}
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  minWalkScore: filters.minWalkScore >= 70 ? 0 : 70,
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                filters.minWalkScore >= 70
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs ring-1 ring-emerald-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/40'
              }`}
            >
              <Footprints className="h-3 w-3 shrink-0 text-emerald-600" />
              <span>{t('ทำเลดี ≥70', 'Walk ≥70')}</span>
            </button>

            <button
              type="button"
              aria-pressed={filters.maxConvM > 0}
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  maxConvM: filters.maxConvM > 0 ? 0 : 300,
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                filters.maxConvM > 0
                  ? 'border-teal-500 bg-teal-50 text-teal-800 shadow-2xs ring-1 ring-teal-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50/40'
              }`}
            >
              <Store className="h-3 w-3 shrink-0 text-teal-600" />
              <span>{t('7-11 ≤300 ม.', '7-11 ≤300m')}</span>
            </button>

            <button
              type="button"
              aria-pressed={filters.maxMallM > 0}
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  maxMallM: filters.maxMallM > 0 ? 0 : 1000,
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                filters.maxMallM > 0
                  ? 'border-violet-500 bg-violet-50 text-violet-800 shadow-2xs ring-1 ring-violet-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:bg-violet-50/40'
              }`}
            >
              <ShoppingBag className="h-3 w-3 shrink-0 text-violet-600" />
              <span>{t('ใกล้ห้าง ≤1 กม.', 'Mall ≤1km')}</span>
            </button>

            <button
              type="button"
              aria-pressed={filters.maxParkM > 0}
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  maxParkM: filters.maxParkM > 0 ? 0 : 1000,
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                filters.maxParkM > 0
                  ? 'border-green-500 bg-green-50 text-green-800 shadow-2xs ring-1 ring-green-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-green-300 hover:bg-green-50/40'
              }`}
            >
              <Trees className="h-3 w-3 shrink-0 text-green-600" />
              <span>{t('ใกล้สวน ≤1 กม.', 'Park ≤1km')}</span>
            </button>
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
              {t('ตัวกรองขั้นสูง', 'Advanced filters')}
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
                  <span className="font-medium text-slate-700">
                    {t('วันเข้าออฟฟิศ / เดือน', 'Office days / month')}
                  </span>
                  <span className="font-semibold text-slate-600">
                    {filters.workdays} {t('วัน', 'days')}
                  </span>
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
                        {t(opt.labelTH, opt.labelEN)}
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
                    {t('งบค่าเดินทางสูงสุด', 'Max commute cost')}
                  </label>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {filters.maxCommuteBudget === 0
                      ? t('ไม่จำกัด', 'Any')
                      : `≤ ฿${filters.maxCommuteBudget.toLocaleString()}${t('/ด.', '/mo')}`}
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
                  style={
                    {
                      '--slider-accent': '#059669',
                      '--slider-pct': `${(filters.maxCommuteBudget / 4000) * 100}%`,
                    } as CSSProperties
                  }
                  className="bkk-slider w-full"
                />
              </div>

              {/* Max Walk Distance */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="flex items-center gap-1 font-medium text-slate-700">
                    <Footprints className="h-3.5 w-3.5 text-slate-500" />
                    {t('ระยะเดินถึงสถานี', 'Max walk to station')}
                  </label>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {filters.walkMaxM} {t('ม.', 'm')}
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
                  style={
                    {
                      '--slider-accent': '#334155',
                      '--slider-pct': `${((filters.walkMaxM - 400) / (1200 - 400)) * 100}%`,
                    } as CSSProperties
                  }
                  className="bkk-slider w-full"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  {t(
                    `เกิน ${filters.walkMaxM} ม. คิดเป็นวินมอเตอร์ไซค์อัตโนมัติ`,
                    `Over ${filters.walkMaxM}m automatically adds a motorbike taxi fare`
                  )}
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
                <span>
                  {t('เฉพาะราคาจริงจากผู้เช่ายืนยันแล้ว', 'Tenant-verified rents only')}
                </span>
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
            <span>{t('กำลังคำนวณเส้นทาง...', 'Calculating routes...')}</span>
          </div>
        ) : searchFailed ? (
          <div role="status" className="text-rose-700">
            {t('ค้นหาที่พักไม่สำเร็จ', 'Search failed')}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 tabular-nums">
              <span>
                <strong className="text-slate-900">{reachableCount}</strong>{' '}
                {t('สถานี', 'stations')}
              </span>
              <span className="text-slate-300">•</span>
              <span>
                <strong className="text-indigo-700">{listingCount.toLocaleString()}</strong>{' '}
                {t('ที่พัก', 'places')}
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
