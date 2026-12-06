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
  CompareRouteSelection,
  ListingResult,
  NetworkEdge,
  OfficePoint,
  OfficePreset,
  ReachableStation,
  SearchFilters,
  SearchResponse,
  SortMode,
  Station,
  TelemetryInfo,
} from './types/commute';
import {
  buildSharedSearchUrl,
  parseSharedSearch,
  type SharedSearchState,
} from './utils/sharedSearch';
import {
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  type TransitLineKey,
} from './utils/transitLines';

const DEFAULT_OFFICE: OfficePoint = { lat: 13.7367, lng: 100.5603 }; // Asok

const DEFAULT_FILTERS: SearchFilters = {
  maxMinutes: 35,
  maxRent: 0,
  maxTotalBudget: 0,
  maxCommuteBudget: 0,
  propertyType: 'all',
  verifiedOnly: false,
  workdays: 22,
  walkMaxM: 800,
};
const EMPTY_LISTINGS: ListingResult[] = [];
const EMPTY_REACHABLE_STATIONS: ReachableStation[] = [];
const EMPTY_ORIGIN_LINES: TransitLineKey[] = [];
const SAVED_SEARCH_KEY = 'bangkok-commute-map:search';
const DEFAULT_SHARED_SEARCH: SharedSearchState = {
  office: DEFAULT_OFFICE,
  activePresetId: 'asok',
  placeLabel: null,
  stationId: null,
  filters: DEFAULT_FILTERS,
  sortMode: 'time',
  originLines: [],
  query: '',
  comparePicks: [],
  compareOpen: false,
  useSelectedRoutes: true,
};

type MobileTab = 'map' | 'list' | 'filters';

function readInitialSearch() {
  const url = new URL(window.location.href);
  const shared = parseSharedSearch(url, DEFAULT_SHARED_SEARCH);
  if (shared) return { state: shared, openedFromLink: true };

  try {
    const saved = window.localStorage.getItem(SAVED_SEARCH_KEY);
    if (saved) {
      url.search = saved;
      const search = parseSharedSearch(url, DEFAULT_SHARED_SEARCH);
      if (search) return { state: search, openedFromLink: false };
    }
  } catch {
    // The search still works when browser storage is disabled.
  }
  return { state: DEFAULT_SHARED_SEARCH, openedFromLink: false };
}

function routeSelection(listing: ListingResult): CompareRouteSelection {
  return {
    listing_id: listing.id,
    origin_station_id: listing.origin_station.id,
    dest_station_id: listing.dest_station.id,
  };
}

export default function App() {
  const [{ state: initialSearch, openedFromLink }] = useState(readInitialSearch);
  const [showShareLinkInAddress, setShowShareLinkInAddress] = useState(openedFromLink);
  const [presets, setPresets] = useState<OfficePreset[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [networkEdges, setNetworkEdges] = useState<NetworkEdge[]>([]);
  const [activePresetId, setActivePresetId] = useState(initialSearch.activePresetId);
  const [selectedPlaceLabel, setSelectedPlaceLabel] = useState(initialSearch.placeLabel);
  const [selectedStationId, setSelectedStationId] = useState(initialSearch.stationId);
  const selectedStation = allStations.find((station) => station.id === selectedStationId) ?? null;
  const [lineHighlight, setLineHighlight] = useState<{
    lines: TransitLineKey[];
    inspected: TransitLineKey | null;
    fitTick: number;
    filterOnly: boolean;
  }>({
    lines: initialSearch.originLines,
    inspected: null,
    fitTick: 0,
    filterOnly: initialSearch.originLines.length > 0,
  });
  const [office, setOffice] = useState(initialSearch.office);
  const [filters, setFilters] = useState(initialSearch.filters);
  const [query, setQuery] = useState(initialSearch.query);
  const [mobileTab, setMobileTab] = useState<MobileTab>(
    initialSearch.comparePicks.length > 0 || initialSearch.query ? 'list' : 'map'
  );

  const [sortMode, setSortMode] = useState<SortMode>(initialSearch.sortMode);
  const [refreshTick, setRefreshTick] = useState(0);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const appliedOriginLines = lineHighlight.filterOnly ? lineHighlight.lines : EMPTY_ORIGIN_LINES;
  const originLines = appliedOriginLines.join(',');
  const searchQuery = query.trim().replace(/\s+/g, ' ');
  const searchRequest = useMemo(
    () => ({ office, filters, sortMode, originLines, searchQuery, refreshTick }),
    [office, filters, sortMode, originLines, searchQuery, refreshTick]
  );
  const [completedSearch, setCompletedSearch] = useState<{
    request: typeof searchRequest;
    data?: SearchResponse;
    telemetry?: TelemetryInfo;
    error?: string;
  } | null>(null);

  const currentSearch = completedSearch?.request === searchRequest ? completedSearch : null;
  const searchData = currentSearch?.data;
  const loading = currentSearch === null;
  const error = currentSearch?.error;
  const stationData =
    completedSearch?.request.office === office &&
    completedSearch.request.filters.maxMinutes === filters.maxMinutes &&
    completedSearch.request.filters.walkMaxM === filters.walkMaxM
      ? completedSearch.data
      : undefined;
  const displayedListings = searchData?.listings ?? EMPTY_LISTINGS;
  const displayedTotalCount = searchData?.total_listings_count ?? 0;

  const [comparePicks, setComparePicks] = useState(initialSearch.comparePicks);
  const [compareOpen, setCompareOpen] = useState(initialSearch.compareOpen);
  const [useSelectedRoutes, setUseSelectedRoutes] = useState(initialSearch.useSelectedRoutes);
  const compareIds = useMemo(() => comparePicks.map((pick) => pick.listing_id), [comparePicks]);
  const completedOffice = completedSearch?.request.office === office
    ? completedSearch.data?.office
    : undefined;
  const compareLat = completedOffice?.lat ?? Number(office.lat.toFixed(5));
  const compareLng = completedOffice?.lng ?? Number(office.lng.toFixed(5));
  const compareRequest = useMemo(() => {
    if (!compareOpen || compareIds.length < 2) return null;
    return {
      office: { lat: compareLat, lng: compareLng },
      workdays: filters.workdays,
      walkMaxM: filters.walkMaxM,
      listingIds: compareIds,
      routes: useSelectedRoutes
        ? comparePicks.filter((pick) => pick.origin_station_id && pick.dest_station_id)
        : [],
      refreshTick,
    };
  }, [
    compareOpen, compareIds, compareLat, compareLng, filters.workdays, filters.walkMaxM,
    comparePicks, refreshTick, useSelectedRoutes,
  ]);
  const [completedCompare, setCompletedCompare] = useState<{
    request: NonNullable<typeof compareRequest>;
    data?: CompareResponse;
    error?: string;
  } | null>(null);
  const comparison = completedCompare?.request === compareRequest ? completedCompare : null;

  const shareUrl = useMemo(() => buildSharedSearchUrl(new URL(window.location.href), {
    office,
    activePresetId,
    placeLabel: selectedPlaceLabel,
    stationId: selectedStationId,
    filters,
    sortMode,
    originLines: appliedOriginLines,
    query: searchQuery,
    comparePicks,
    compareOpen,
    useSelectedRoutes,
  }), [
    office, activePresetId, selectedPlaceLabel, selectedStationId, filters, sortMode,
    appliedOriginLines, searchQuery, comparePicks, compareOpen, useSelectedRoutes,
  ]);
  const [shareFeedback, setShareFeedback] = useState<{ url: string; status: 'copied' | 'failed' } | null>(null);
  const shareStatus = shareFeedback?.url === shareUrl.href ? shareFeedback.status : 'idle';

  const [reportListing, setReportListing] = useState<ListingResult | null>(null);
  const [reportInitialRent, setReportInitialRent] = useState<number | null>(null);

  useEffect(() => {
    if (showShareLinkInAddress && window.location.href !== shareUrl.href) {
      window.history.replaceState(window.history.state, '', shareUrl.href);
    }
    try {
      window.localStorage.setItem(SAVED_SEARCH_KEY, shareUrl.search);
    } catch {
      // A share link can still be copied without browser storage.
    }
  }, [showShareLinkInAddress, shareUrl]);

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
    const controller = new AbortController();
    const { office, filters, sortMode, originLines, searchQuery } = searchRequest;
    const timer = window.setTimeout(() => {
      searchCommute(office, filters, sortMode, originLines, searchQuery, controller.signal)
        .then(({ data, telemetry }) => {
          if (controller.signal.aborted) return;
          setCompletedSearch({ request: searchRequest, data, telemetry });
          setSelectedListingId((prev) =>
            prev && data.listings.some((l) => l.id === prev) ? prev : null
          );
          setComparePicks((picks) => {
            if (picks.every((pick) => pick.origin_station_id)) return picks;
            return picks.map((pick) => {
              if (pick.origin_station_id) return pick;
              const listing = data.listings.find((item) => item.id === pick.listing_id);
              return listing ? routeSelection(listing) : pick;
            });
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setCompletedSearch({
            request: searchRequest,
            error: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ API ได้',
          });
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchRequest]);

  useEffect(() => {
    if (!compareRequest) return;
    const controller = new AbortController();
    const { office, workdays, walkMaxM, listingIds, routes } = compareRequest;
    compareListings(office, workdays, walkMaxM, listingIds, routes, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCompletedCompare({ request: compareRequest, data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCompletedCompare({
          request: compareRequest,
          error: error instanceof Error ? error.message : 'เปรียบเทียบไม่สำเร็จ',
        });
      });
    return () => controller.abort();
  }, [compareRequest]);

  const handleChangeOffice = useCallback((next: OfficePoint) => {
    if (next.lat === office.lat && next.lng === office.lng) return;
    setOffice(next);
    // Keep the shortlist when switching offices and refresh its saved routes.
    setComparePicks((picks) => picks.map((pick) => ({
      ...pick,
      origin_station_id: '',
      dest_station_id: '',
    })));
  }, [office]);

  const handleSelectPreset = useCallback((preset: OfficePreset) => {
    setActivePresetId(preset.id);
    setSelectedPlaceLabel(null);
    setSelectedStationId(null);
    handleChangeOffice({ lat: preset.lat, lng: preset.lng });
  }, [handleChangeOffice]);

  const handleSelectPlace = useCallback((place: PlaceResult) => {
    setActivePresetId(null);
    setSelectedStationId(null);
    setSelectedPlaceLabel(place.name);
    handleChangeOffice({ lat: place.lat, lng: place.lng });
  }, [handleChangeOffice]);

  const handleSelectStation = useCallback((station: Station) => {
    const meta = getLineMeta(station.line_code);
    const code = getStationShortCode(station.id);
    setActivePresetId(null);
    setSelectedStationId(station.id);
    setSelectedPlaceLabel(`${meta.shortLabelTH} · ${station.name_th} (${code})`);
    handleChangeOffice({ lat: station.lat, lng: station.lng });
    setLineHighlight((prev) => ({
      lines: [normalizeLineKey(station.line_code)],
      inspected: prev.inspected,
      fitTick: prev.fitTick,
      filterOnly: false,
    }));
  }, [handleChangeOffice]);

  const handleMoveOffice = useCallback((next: OfficePoint) => {
    setActivePresetId(null);
    setSelectedPlaceLabel(null);
    setSelectedStationId(null);
    handleChangeOffice(next);
  }, [handleChangeOffice]);

  const handleLocateUser = useCallback((next: OfficePoint) => {
    setActivePresetId(null);
    setSelectedStationId(null);
    setSelectedPlaceLabel('ตำแหน่งปัจจุบันของฉัน');
    handleChangeOffice(next);
  }, [handleChangeOffice]);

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
    setQuery('');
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
    const listing = displayedListings.find((item) => item.id === id);
    setComparePicks((picks) => {
      if (picks.some((pick) => pick.listing_id === id)) {
        return picks.filter((pick) => pick.listing_id !== id);
      }
      if (!listing || picks.length >= 3) return picks;
      return [...picks, routeSelection(listing)];
    });
  }, [displayedListings]);

  const handleShare = useCallback(async () => {
    const url = shareUrl.href;
    try {
      await navigator.clipboard.writeText(url);
      setShareFeedback({ url, status: 'copied' });
    } catch {
      setShowShareLinkInAddress(true);
      setShareFeedback({ url, status: 'failed' });
    }
  }, [shareUrl]);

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
    filters.maxRent > 0 ||
    filters.maxTotalBudget > 0 ||
    filters.maxCommuteBudget !== DEFAULT_FILTERS.maxCommuteBudget ||
    filters.verifiedOnly !== DEFAULT_FILTERS.verifiedOnly ||
    filters.workdays !== DEFAULT_FILTERS.workdays ||
    filters.walkMaxM !== DEFAULT_FILTERS.walkMaxM ||
    filters.propertyType !== 'all' ||
    searchQuery !== '' ||
    lineHighlight.filterOnly;

  const activeFilterTags = useMemo(() => {
    const tags: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.propertyType !== 'all') {
      tags.push({
        key: 'ptype',
        label: filters.propertyType === 'condo' ? 'เฉพาะคอนโด' : 'เฉพาะอพาร์ตเมนต์',
        onRemove: () => setFilters((prev) => ({ ...prev, propertyType: 'all' })),
      });
    }
    if (filters.maxRent > 0) {
      tags.push({
        key: 'rent',
        label: `เช่า ≤ ฿${filters.maxRent.toLocaleString()}`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxRent: 0 })),
      });
    }
    if (filters.maxTotalBudget > 0) {
      tags.push({
        key: 'total-budget',
        label: `รวม ≤ ฿${filters.maxTotalBudget.toLocaleString()}/ด.`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxTotalBudget: 0 })),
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
    filters.propertyType,
    filters.maxRent,
    filters.maxTotalBudget,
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
          onResetFilters={handleResetFilters}
          hasActiveFilters={hasActiveFilters}
          nearestStations={stationData?.nearest_office_stations ?? []}
          reachableCount={stationData?.reachable_stations.length ?? 0}
          listingCount={displayedTotalCount}
          telemetry={currentSearch?.telemetry ?? null}
          loading={loading}
          searchFailed={Boolean(error)}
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
          selectedStationId={selectedStationId}
          reachableStations={stationData?.reachable_stations ?? EMPTY_REACHABLE_STATIONS}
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
          query={query}
          onQueryChange={setQuery}
          selectedListingId={selectedListingId}
          onSelectListing={handleSelectListing}
          compareIds={compareIds}
          onToggleCompare={handleToggleCompare}
          onClearCompare={() => setComparePicks([])}
          onOpenCompare={() => setCompareOpen(true)}
          onOpenReportPrice={handleOpenReportFromDrawer}
          onShare={handleShare}
          shareStatus={compareOpen ? 'idle' : shareStatus}
          activeFilterTags={activeFilterTags}
          loading={loading}
          searchFailed={Boolean(error)}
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
          <span>ที่พัก{searchData && ` (${displayedTotalCount.toLocaleString()})`}</span>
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
        loading={compareOpen && comparison === null}
        error={comparison?.error ?? null}
        data={comparison?.data ?? null}
        useSelectedRoutes={useSelectedRoutes}
        onChangeUseSelectedRoutes={setUseSelectedRoutes}
        onClose={() => setCompareOpen(false)}
        onShare={handleShare}
        shareStatus={shareStatus}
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
