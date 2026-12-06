import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MapPin, Search, TrainFront, X } from 'lucide-react';
import { searchBangkokPlaces, type PlaceResult } from '../api/places';
import type { Station } from '../types/commute';
import { getStationDisplayName, useI18n } from '../utils/i18n';
import {
  TRANSIT_LINES,
  getLineMeta,
  getStationShortCode,
  searchStations,
  type TransitLineKey,
} from '../utils/transitLines';

interface OfficeSearchBoxProps {
  selectedLabel: string | null;
  selectedStation: Station | null;
  stations: Station[];
  onSelectPlace: (place: PlaceResult) => void;
  onSelectStation: (station: Station) => void;
}

type SearchTab = 'all' | 'station';

type DropdownItem =
  | { kind: 'station'; key: string; station: Station }
  | { kind: 'place'; key: string; place: PlaceResult };

export function OfficeSearchBox({
  selectedLabel,
  selectedStation,
  stations,
  onSelectPlace,
  onSelectStation,
}: OfficeSearchBoxProps) {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<SearchTab>('all');
  const [lineFilter, setLineFilter] = useState<TransitLineKey | null>(null);
  const [query, setQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchedEmptyPlaces, setSearchedEmptyPlaces] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Close dropdown on click outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Instant client-side search across all 192 Bangkok rail stations (0 ms latency)
  const matchedStations = useMemo(() => {
    const trimmed = query.trim();
    if (tab === 'station') {
      return searchStations(stations, trimmed, lineFilter, lineFilter && !trimmed ? 50 : 18);
    }
    if (trimmed.length < 1) return [];
    return searchStations(stations, trimmed, null, 8);
  }, [stations, query, tab, lineFilter]);

  // Debounced OSM place search with AbortController (only in unified "all" mode)
  useEffect(() => {
    const trimmed = query.trim();
    if (tab === 'station' || trimmed.length < 2) {
      setPlaceResults([]);
      setSearchedEmptyPlaces(false);
      setLoadingPlaces(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingPlaces(true);
      setSearchedEmptyPlaces(false);
      searchBangkokPlaces(trimmed, controller.signal)
        .then((items) => {
          setPlaceResults(items);
          setSearchedEmptyPlaces(items.length === 0);
          setOpen(true);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setPlaceResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingPlaces(false);
        });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, tab]);

  const combinedItems = useMemo<DropdownItem[]>(() => {
    const list: DropdownItem[] = matchedStations.map((st) => ({
      kind: 'station',
      key: `st:${st.id}`,
      station: st,
    }));
    if (tab === 'all') {
      for (const p of placeResults) {
        list.push({ kind: 'place', key: `pl:${p.id}`, place: p });
      }
    }
    return list;
  }, [matchedStations, placeResults, tab]);

  useEffect(() => {
    setActiveIndex(combinedItems.length > 0 ? 0 : -1);
  }, [combinedItems.length, query, tab, lineFilter]);

  const handlePickStation = (st: Station) => {
    const code = getStationShortCode(st.id);
    setQuery(`${getStationDisplayName(st, lang)} (${code})`);
    setOpen(false);
    setActiveIndex(-1);
    onSelectStation(st);
  };

  const handlePickPlace = (place: PlaceResult) => {
    setQuery(place.name);
    setOpen(false);
    setActiveIndex(-1);
    onSelectPlace(place);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || combinedItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % combinedItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? combinedItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      const chosen = combinedItems[activeIndex];
      if (chosen.kind === 'station') {
        handlePickStation(chosen.station);
      } else {
        handlePickPlace(chosen.place);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showDropdown =
    open &&
    (tab === 'station' ||
      matchedStations.length > 0 ||
      placeResults.length > 0 ||
      (searchedEmptyPlaces && query.trim().length >= 2));

  const selectedLineMeta = selectedStation ? getLineMeta(selectedStation.line_code) : null;

  return (
    <div ref={containerRef} className="relative">
      {/* Mode Switcher: All (Stations + Places) vs Dedicated Rail Station Browser */}
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => {
            setTab('all');
            setLineFilter(null);
            if (query.trim().length > 0) setOpen(true);
          }}
          className={`flex items-center justify-center gap-1 rounded-md py-1 transition ${
            tab === 'all'
              ? 'bg-white text-indigo-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Search className="h-3 w-3" />
          {t('สถานี / ตึกออฟฟิศ', 'Station / Office')}
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('station');
            setOpen(true);
          }}
          className={`flex items-center justify-center gap-1 rounded-md py-1 transition ${
            tab === 'station'
              ? 'bg-white text-indigo-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <TrainFront className="h-3 w-3" />
          {t(`เลือกสถานีรถไฟฟ้า (${stations.length || 192})`, `Rail Stations (${stations.length || 192})`)}
        </button>
      </div>

      {/* Search Input */}
      <div className="relative">
        {tab === 'station' ? (
          <TrainFront className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
        ) : (
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        )}
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (tab === 'station' || combinedItems.length > 0 || searchedEmptyPlaces) {
              setOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            tab === 'station'
              ? t(
                  'พิมพ์ชื่อสถานี / รหัส / สีสาย (เช่น อโศก, E4, สีทอง, แดง)',
                  'Station name, code, or line (e.g. Asok, E4, Gold, Red)'
                )
              : t(
                  'ค้นหาสถานีรถไฟฟ้า หรือ ตึกออฟฟิศ (เช่น อโศก, สีทอง, G Tower)',
                  'Search station or office building (e.g. Asok, Siam, G Tower)'
                )
          }
          aria-label={t('ค้นหาสถานีรถไฟฟ้าหรือสถานที่ตั้งออฟฟิศในกรุงเทพฯ', 'Search Bangkok transit station or office')}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        {loadingPlaces ? (
          <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-500" />
        ) : query.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setPlaceResults([]);
              setSearchedEmptyPlaces(false);
              if (tab !== 'station') setOpen(false);
            }}
            aria-label="ล้างคำค้นหา"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* Selected Pin Indicator */}
      {selectedLabel && (
        <div className="mt-1.5 flex items-center gap-1.5 truncate text-[11px] text-indigo-700">
          {selectedStation && selectedLineMeta ? (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: selectedLineMeta.color,
                color: selectedLineMeta.textOnColor,
              }}
            >
              {getStationShortCode(selectedStation.id)}
            </span>
          ) : (
            <MapPin className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate font-medium">หมุดปัจจุบัน: {selectedLabel}</span>
        </div>
      )}

      {/* Results Dropdown */}
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-[600] mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {/* Quick Line Filter Chips in Station Mode */}
          {tab === 'station' && (
            <div className="border-b border-slate-100 bg-slate-50/80 px-2.5 py-2">
              <div className="mb-1 text-[10px] font-semibold text-slate-500">
                กรองสถานีตามสายรถไฟฟ้า:
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setLineFilter(null)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                    lineFilter === null
                      ? 'bg-slate-800 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  ทุกสาย
                </button>
                {TRANSIT_LINES.map((line) => {
                  const active = lineFilter === line.key;
                  return (
                    <button
                      key={line.key}
                      type="button"
                      onClick={() => setLineFilter(active ? null : line.key)}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        active
                          ? 'ring-2 ring-slate-900/20'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                      style={
                        active
                          ? { backgroundColor: line.color, color: line.textOnColor }
                          : undefined
                      }
                    >
                      {!active && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: line.color }}
                        />
                      )}
                      {line.shortLabelTH}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto py-1">
            {matchedStations.length > 0 && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  สถานีรถไฟฟ้า ({matchedStations.length})
                </div>
                {matchedStations.map((st, idx) => {
                  const meta = getLineMeta(st.line_code);
                  const code = getStationShortCode(st.id);
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`st:${st.id}`}
                      type="button"
                      onClick={() => handlePickStation(st)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-950'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="inline-flex h-5 min-w-[38px] shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold shadow-2xs"
                        style={{
                          backgroundColor: meta.color,
                          color: meta.textOnColor,
                        }}
                      >
                        {code}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">
                          {st.name_th}{' '}
                          <span className="font-normal text-slate-500">({st.name_en})</span>
                        </div>
                        <div className="flex items-center gap-1.5 truncate text-[10px] text-slate-500">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate">{meta.nameTH}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {tab === 'all' && placeResults.length > 0 && (
              <>
                <div className="mt-1 border-t border-slate-100 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  อาคาร / สถานที่ (OpenStreetMap)
                </div>
                {placeResults.map((item, pIdx) => {
                  const globalIdx = matchedStations.length + pIdx;
                  return (
                    <button
                      key={`pl:${item.id}`}
                      type="button"
                      onClick={() => handlePickPlace(item)}
                      onMouseEnter={() => setActiveIndex(globalIdx)}
                      className={`flex w-full items-start gap-2.5 px-3 py-2 text-left transition ${
                        globalIdx === activeIndex
                          ? 'bg-indigo-50 text-indigo-950'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{item.name}</div>
                        <div className="truncate text-[11px] text-slate-500">{item.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {combinedItems.length === 0 && (
              <div className="px-3 py-3 text-xs text-slate-500">
                {tab === 'station'
                  ? 'ไม่พบสถานีที่ตรงกัน ลองพิมพ์ชื่อไทย/อังกฤษ รหัสสถานี (เช่น E4, BL22, RN10) หรือชื่อสีสายรถไฟฟ้า'
                  : 'ไม่พบสถานีหรือสถานที่ในเขตกรุงเทพฯ ลองพิมพ์ชื่อภาษาอังกฤษหรือชื่อสถานีใกล้เคียงดูครับ'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-3 py-1 text-[10px] text-slate-400">
            <span>BTS / MRT / ARL / SRT ({stations.length || 192} สถานี)</span>
            {tab === 'all' && <span>+ OpenStreetMap</span>}
          </div>
        </div>
      )}
    </div>
  );
}
