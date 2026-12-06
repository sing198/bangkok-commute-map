import { useCallback, useEffect, useMemo, useState } from 'react';
import { List, Map as MapIcon, SlidersHorizontal } from 'lucide-react';
import {
  compareListings,
  fetchPresets,
  fetchTransitNetwork,
  searchCommute,
} from './api/client';
import type { PlaceResult } from './api/places';
import { CommuteMap } from './components/CommuteMap';
import { CompareModal } from './components/CompareModal';
import { FilterSidebar } from './components/FilterSidebar';
import { ListingDrawer } from './components/ListingDrawer';
import { PriceReportModal } from './components/PriceReportModal';
import type {
  CompareResponse,
  ListingResult,
  NetworkEdge,
  OfficePoint,
  OfficePreset,
  PropertyTypeFilter,
  SearchFilters,
  SearchResponse,
  SortMode,
  Station,
  TelemetryInfo,
} from './types/commute';
import {
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  type TransitLineKey,
} from './utils/transitLines';

const DEFAULT_OFFICE: OfficePoint = { lat: 13.7367, lng: 100.5603 }; // Asok

const DEFAULT_FILTERS: SearchFilters = {
  maxMinutes: 35,
  maxCommuteBudget: 0,
  verifiedOnly: false,
  workdays: 22,
  walkMaxM: 800,
};

type MobileTab = 'map' | 'list' | 'filters';

export default function App() {
  const [presets, setPresets] = useState<OfficePreset[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [networkEdges, setNetworkEdges] = useState<NetworkEdge[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>('asok');
  const [selectedPlaceLabel, setSelectedPlaceLabel] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [lineHighlight, setLineHighlight] = useState<{
    lines: TransitLineKey[];
    inspected: TransitLineKey | null;
    fitTick: number;
    filterOnly: boolean;
  }>({ lines: [], inspected: null, fitTick: 0, filterOnly: false });
  const [office, setOffice] = useState<OfficePoint>(DEFAULT_OFFICE);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<PropertyTypeFilter>('all');
  const [maxRentFilter, setMaxRentFilter] = useState<number>(0);
  const [mobileTab, setMobileTab] = useState<MobileTab>('map');

  const [searchData, setSearchData] = useState<SearchResponse | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sortMode, setSortMode] = useState<SortMode>('time');
  const [refreshTick, setRefreshTick] = useState(0);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);

  const [reportListing, setReportListing] = useState<ListingResult | null>(null);
  const [reportInitialRent, setReportInitialRent] = useState<number | null>(null);

  useEffect(() => {
    fetchPresets()
      .then((list) => setPresets(list))
      .catch(() => {
        // Fallback if API is starting up
      });
    fetchTransitNetwork()
      .then((net) => {
        setAllStations(net.stations ?? []);
        setNetworkEdges(net.edges ?? []);
      })
      .catch(() => {
        // Fallback if API is starting up
      });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let cancelled = false;
      setLoading(true);
      setError(null);

      searchCommute(office, filters, sortMode)
        .then(({ data, telemetry: meta }) => {
          if (cancelled) return;
          setSearchData(data);
          setTelemetry(meta);
          setSelectedListingId((prev) =>
            prev && data.listings.some((l) => l.id === prev) ? prev : null
          );
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ API ได้');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }, 180);

    return () => window.clearTimeout(timer);
  }, [office, filters, sortMode, refreshTick]);

  const handleSelectPreset = useCallback((preset: OfficePreset) => {
    setActivePresetId(preset.id);
    setSelectedPlaceLabel(null);
    setSelectedStation(null);
    setOffice({ lat: preset.lat, lng: preset.lng });
  }, []);

  const handleSelectPlace = useCallback((place: PlaceResult) => {
    setActivePresetId(null);
    setSelectedStation(null);
    setSelectedPlaceLabel(place.name);
    setOffice({ lat: place.lat, lng: place.lng });
  }, []);

  const handleSelectStation = useCallback((station: Station) => {
    const meta = getLineMeta(station.line_code);
    const code = getStationShortCode(station.id);
    setActivePresetId(null);
    setSelectedStation(station);
    setSelectedPlaceLabel(`${meta.shortLabelTH} · ${station.name_th} (${code})`);
    setOffice({ lat: station.lat, lng: station.lng });
    setLineHighlight((prev) => ({
      lines: [normalizeLineKey(station.line_code)],
      inspected: prev.inspected,
      fitTick: prev.fitTick,
      filterOnly: false,
    }));
  }, []);

  const handleMoveOffice = useCallback((next: OfficePoint) => {
    setActivePresetId(null);
    setSelectedPlaceLabel(null);
    setSelectedStation(null);
    setOffice(next);
  }, []);

  const handleLocateUser = useCallback((next: OfficePoint) => {
    setActivePresetId(null);
    setSelectedStation(null);
    setSelectedPlaceLabel('ตำแหน่งปัจจุบันของฉัน');
    setOffice(next);
  }, []);

  const handleToggleHighlightLine = useCallback((lineKey: TransitLineKey) => {
    setLineHighlight((prev) => {
      if (prev.lines.includes(lineKey)) {
        const nextLines = prev.lines.filter((k) => k !== lineKey);
        return {
          lines: nextLines,
          inspected:
            prev.inspected === lineKey
              ? nextLines[nextLines.length - 1] ?? null
              : prev.inspected,
          fitTick: prev.fitTick,
          filterOnly: nextLines.length === 0 ? false : prev.filterOnly,
        };
      }
      return {
        lines: [...prev.lines, lineKey],
        inspected: lineKey,
        fitTick: prev.fitTick + 1,
        filterOnly: prev.filterOnly,
      };
    });
  }, []);

  const handleInspectLine = useCallback((lineKey: TransitLineKey) => {
    setLineHighlight((prev) => ({
      lines: [lineKey],
      inspected: lineKey,
      fitTick: prev.fitTick,
      filterOnly: prev.filterOnly,
    }));
  }, []);

  const handleCloseInspectedLine = useCallback(() => {
    setLineHighlight((prev) => ({
      ...prev,
      inspected: null,
    }));
  }, []);

  const handleClearHighlightedLines = useCallback(() => {
    setLineHighlight((prev) => ({
      lines: [],
      inspected: null,
      fitTick: prev.fitTick,
      filterOnly: false,
    }));
  }, []);

  const handleToggleFilterByHighlightedLines = useCallback(() => {
    setLineHighlight((prev) => ({
      ...prev,
      filterOnly: !prev.filterOnly,
    }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setPropertyTypeFilter('all');
    setMaxRentFilter(0);
    setLineHighlight((prev) => ({
      lines: [],
      inspected: null,
      fitTick: prev.fitTick,
      filterOnly: false,
    }));
  }, []);

  const handleSelectListing = useCallback((listing: ListingResult) => {
    setSelectedListingId((prev) => (prev === listing.id ? null : listing.id));
  }, []);

  const handleToggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  }, []);

  const handleOpenCompare = useCallback(async () => {
    if (compareIds.length < 2) return;
    setCompareOpen(true);
    setCompareLoading(true);
    setCompareError(null);
    try {
      const resp = await compareListings(
        office,
        filters.workdays,
        filters.walkMaxM,
        compareIds
      );
      setCompareData(resp);
    } catch (err: unknown) {
      setCompareError(err instanceof Error ? err.message : 'เปรียบเทียบไม่สำเร็จ');
    } finally {
      setCompareLoading(false);
    }
  }, [compareIds, office, filters.workdays, filters.walkMaxM]);

  const handleOpenReportFromDrawer = useCallback((listing: ListingResult) => {
    setReportInitialRent(null);
    setReportListing(listing);
  }, []);

  const handleSharePriceFromCompare = useCallback(
    (listing: ListingResult, rentTHB: number) => {
      setReportInitialRent(rentTHB);
      setReportListing(listing);
    },
    []
  );

  const handlePriceReported = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const hasActiveFilters =
    filters.maxMinutes !== DEFAULT_FILTERS.maxMinutes ||
    filters.maxCommuteBudget !== DEFAULT_FILTERS.maxCommuteBudget ||
    filters.verifiedOnly !== DEFAULT_FILTERS.verifiedOnly ||
    filters.workdays !== DEFAULT_FILTERS.workdays ||
    filters.walkMaxM !== DEFAULT_FILTERS.walkMaxM ||
    propertyTypeFilter !== 'all' ||
    maxRentFilter > 0 ||
    lineHighlight.filterOnly;

  const hasClientFilter =
    (lineHighlight.filterOnly && lineHighlight.lines.length > 0) ||
    propertyTypeFilter !== 'all' ||
    maxRentFilter > 0;

  const displayedListings = useMemo(() => {
    let list = searchData?.listings ?? [];
    if (lineHighlight.filterOnly && lineHighlight.lines.length > 0) {
      const lineSet = new Set<TransitLineKey>(lineHighlight.lines);
      list = list.filter((item) => lineSet.has(normalizeLineKey(item.origin_station.line_code)));
    }
    if (propertyTypeFilter !== 'all') {
      list = list.filter((item) => item.property_type === propertyTypeFilter);
    }
    if (maxRentFilter > 0) {
      list = list.filter((item) => {
        if (item.price_status === 'verified' && item.monthly_rent_thb > 0) {
          return item.monthly_rent_thb <= maxRentFilter;
        }
        const hasMarket =
          (item.price_tier === 'portal_building' ||
            item.price_tier === 'market_har' ||
            item.price_tier === 'market_kaggle') &&
          (item.estimated_rent_thb ?? 0) > 0;
        if (!hasMarket) return false;
        const floorRent = item.estimated_rent_min_thb || item.estimated_rent_thb || 0;
        return floorRent > 0 && floorRent <= maxRentFilter;
      });
    }
    return list;
  }, [
    searchData?.listings,
    lineHighlight.filterOnly,
    lineHighlight.lines,
    propertyTypeFilter,
    maxRentFilter,
  ]);

  const displayedTotalCount = hasClientFilter
    ? displayedListings.length
    : searchData?.total_listings_count ?? displayedListings.length;

  const activeFilterTags = useMemo(() => {
    const tags: { key: string; label: string; onRemove: () => void }[] = [];
    if (propertyTypeFilter !== 'all') {
      tags.push({
        key: 'ptype',
        label: propertyTypeFilter === 'condo' ? 'เฉพาะคอนโด' : 'เฉพาะอพาร์ตเมนต์',
        onRemove: () => setPropertyTypeFilter('all'),
      });
    }
    if (maxRentFilter > 0) {
      tags.push({
        key: 'rent',
        label: `เช่า ≤ ฿${maxRentFilter.toLocaleString()}`,
        onRemove: () => setMaxRentFilter(0),
      });
    }
    if (lineHighlight.filterOnly && lineHighlight.lines.length > 0) {
      const names = lineHighlight.lines.map((k) => getLineMeta(k).shortLabelTH).join(', ');
      tags.push({
        key: 'lines',
        label: `สาย: ${names}`,
        onRemove: () => setLineHighlight((prev) => ({ ...prev, filterOnly: false })),
      });
    }
    if (filters.maxCommuteBudget > 0) {
      tags.push({
        key: 'commute-budget',
        label: `เดินทาง ≤ ฿${filters.maxCommuteBudget.toLocaleString()}`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxCommuteBudget: 0 })),
      });
    }
    if (filters.verifiedOnly) {
      tags.push({
        key: 'verified',
        label: 'เฉพาะผู้เช่ายืนยัน',
        onRemove: () => setFilters((prev) => ({ ...prev, verifiedOnly: false })),
      });
    }
    return tags;
  }, [
    propertyTypeFilter,
    maxRentFilter,
    lineHighlight.filterOnly,
    lineHighlight.lines,
    filters.maxCommuteBudget,
    filters.verifiedOnly,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 lg:flex-row">
      {/* Left Sidebar: Presets, Station Search & Filters */}
      <div
        className={`${
          mobileTab === 'filters' ? 'flex flex-1 min-h-0' : 'hidden'
        } lg:flex lg:flex-none lg:h-full`}
      >
        <FilterSidebar
          presets={presets}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          selectedPlaceLabel={selectedPlaceLabel}
          selectedStation={selectedStation}
          stations={allStations}
          onSelectPlace={handleSelectPlace}
          onSelectStation={handleSelectStation}
          filters={filters}
          onChangeFilters={setFilters}
          propertyTypeFilter={propertyTypeFilter}
          onChangePropertyTypeFilter={setPropertyTypeFilter}
          maxRentFilter={maxRentFilter}
          onChangeMaxRentFilter={setMaxRentFilter}
          onResetFilters={handleResetFilters}
          hasActiveFilters={hasActiveFilters}
          nearestStations={searchData?.nearest_office_stations ?? []}
          reachableCount={searchData?.reachable_stations.length ?? 0}
          listingCount={displayedTotalCount}
          telemetry={telemetry}
          loading={loading}
        />
      </div>

      {/* Center: Interactive Leaflet Map with Colored Transit Lines & Highlights */}
      <main
        className={`relative min-h-0 flex-1 ${
          mobileTab === 'map' ? 'block' : 'hidden'
        } lg:block lg:h-full`}
      >
        {error && (
          <div className="absolute bottom-14 left-4 right-4 z-[500] rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 shadow-md">
            เชื่อมต่อ Backend ไม่สำเร็จ: {error}
          </div>
        )}
        <CommuteMap
          office={office}
          onMoveOffice={handleMoveOffice}
          onLocateUser={handleLocateUser}
          onSelectStation={handleSelectStation}
          allStations={allStations}
          networkEdges={networkEdges}
          highlightedLines={lineHighlight.lines}
          inspectedLine={lineHighlight.inspected}
          lineFitTick={lineHighlight.fitTick}
          onToggleHighlightLine={handleToggleHighlightLine}
          onInspectLine={handleInspectLine}
          onCloseInspectedLine={handleCloseInspectedLine}
          onClearHighlightedLines={handleClearHighlightedLines}
          filterByHighlightedLines={lineHighlight.filterOnly}
          onToggleFilterByHighlightedLines={handleToggleFilterByHighlightedLines}
          selectedStationId={selectedStation?.id ?? null}
          reachableStations={searchData?.reachable_stations ?? []}
          allSearchListings={searchData?.listings ?? []}
          listings={displayedListings}
          selectedListingId={selectedListingId}
          onSelectListing={handleSelectListing}
          compareIds={compareIds}
        />
      </main>

      {/* Right Drawer: Listings & Compare Trigger */}
      <div
        className={`${
          mobileTab === 'list' ? 'flex flex-1 min-h-0' : 'hidden'
        } lg:flex lg:flex-none lg:h-full`}
      >
        <ListingDrawer
          listings={displayedListings}
          totalListingsCount={displayedTotalCount}
          sortMode={sortMode}
          onChangeSortMode={setSortMode}
          selectedListingId={selectedListingId}
          onSelectListing={handleSelectListing}
          compareIds={compareIds}
          onToggleCompare={handleToggleCompare}
          onClearCompare={() => setCompareIds([])}
          onOpenCompare={handleOpenCompare}
          onOpenReportPrice={handleOpenReportFromDrawer}
          activeFilterTags={activeFilterTags}
          loading={loading}
        />
      </div>

      {/* Mobile Bottom Tab Bar (< lg screens) */}
      <nav className="grid shrink-0 grid-cols-3 border-t border-slate-200 bg-white px-2 py-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('map')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
            mobileTab === 'map' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
          }`}
        >
          <MapIcon className="h-4 w-4" />
          <span>แผนที่</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('list')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
            mobileTab === 'list' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
          }`}
        >
          <List className="h-4 w-4" />
          <span>ที่พัก ({displayedTotalCount.toLocaleString()})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('filters')}
          className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
            mobileTab === 'filters' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>ตัวกรอง</span>
          {hasActiveFilters && (
            <span className="absolute right-6 top-1.5 h-2 w-2 rounded-full bg-indigo-600" />
          )}
        </button>
      </nav>

      {/* Compare 2-3 Locations Modal with Interactive Real-Rent Inputs */}
      <CompareModal
        open={compareOpen}
        loading={compareLoading}
        error={compareError}
        data={compareData}
        onClose={() => setCompareOpen(false)}
        onSharePrice={handleSharePriceFromCompare}
      />

      {/* Crowdsourced Real Rent + Official Link Report Modal */}
      <PriceReportModal
        listing={reportListing}
        initialRent={reportInitialRent}
        onClose={() => setReportListing(null)}
        onSubmitted={handlePriceReported}
      />
    </div>
  );
}
