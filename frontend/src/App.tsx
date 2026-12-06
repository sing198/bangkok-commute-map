import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Heart,
  List,
  Map as MapIcon,
  MapPin,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  compareListings,
  fetchPresets,
  fetchTransitNetwork,
  searchCommute,
} from './api/client';
import type { PlaceResult } from './api/places';
import { CommuteMap } from './components/CommuteMap';
import { FilterSidebar } from './components/FilterSidebar';
import { ListingDrawer } from './components/ListingDrawer';

const CompareModal = lazy(() =>
  import('./components/CompareModal').then((m) => ({ default: m.CompareModal }))
);
const PriceReportModal = lazy(() =>
  import('./components/PriceReportModal').then((m) => ({ default: m.PriceReportModal }))
);
const ShortlistModal = lazy(() =>
  import('./components/ShortlistModal').then((m) => ({ default: m.ShortlistModal }))
);
const SweetSpotChartModal = lazy(() =>
  import('./components/SweetSpotChartModal').then((m) => ({ default: m.SweetSpotChartModal }))
);
const NeighborhoodRankingModal = lazy(() =>
  import('./components/NeighborhoodRankingModal').then((m) => ({
    default: m.NeighborhoodRankingModal,
  }))
);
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
  type SharedShortlistItem,
} from './utils/sharedSearch';
import {
  listingToShortlistEntry,
  loadShortlist,
  saveShortlist,
  type ShortlistEntry,
} from './utils/shortlist';
import {
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  type TransitLineKey,
} from './utils/transitLines';
import {
  getPresetDisplayName,
  getStationDisplayName,
  useI18n,
} from './utils/i18n';

const DEFAULT_OFFICE: OfficePoint = { lat: 13.7367, lng: 100.5603 }; // Asok
const DEFAULT_OFFICE_B_SILOM: OfficePoint = { lat: 13.7285, lng: 100.5343 }; // Silom
const DEFAULT_OFFICE_B_RAMA9: OfficePoint = { lat: 13.7579, lng: 100.5653 }; // Rama 9

const DEFAULT_FILTERS: SearchFilters = {
  maxMinutes: 35,
  maxRent: 0,
  maxTotalBudget: 0,
  maxCommuteBudget: 0,
  propertyType: 'all',
  verifiedOnly: false,
  minWalkScore: 0,
  maxConvM: 0,
  maxMallM: 0,
  maxParkM: 0,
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
  officeB: null,
  activePresetIdB: null,
  placeLabelB: null,
  stationIdB: null,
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
  const { lang, setLang, t } = useI18n();
  const [{ state: initialSearch, openedFromLink }] = useState(readInitialSearch);
  const [showShareLinkInAddress, setShowShareLinkInAddress] = useState(openedFromLink);
  const [presets, setPresets] = useState<OfficePreset[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [networkEdges, setNetworkEdges] = useState<NetworkEdge[]>([]);
  const [activePresetId, setActivePresetId] = useState(initialSearch.activePresetId);
  const [selectedPlaceLabel, setSelectedPlaceLabel] = useState(initialSearch.placeLabel);
  const [selectedStationId, setSelectedStationId] = useState(initialSearch.stationId);
  const [officeB, setOfficeB] = useState<OfficePoint | null>(initialSearch.officeB);
  const [activePresetIdB, setActivePresetIdB] = useState<string | null>(initialSearch.activePresetIdB);
  const [selectedPlaceLabelB, setSelectedPlaceLabelB] = useState<string | null>(initialSearch.placeLabelB);
  const [selectedStationIdB, setSelectedStationIdB] = useState<string | null>(initialSearch.stationIdB);
  const [activeOfficeSlot, setActiveOfficeSlot] = useState<'A' | 'B'>('A');
  const isDualMode = officeB !== null;
  const selectedStationA = allStations.find((station) => station.id === selectedStationId) ?? null;
  const selectedStationB = allStations.find((station) => station.id === selectedStationIdB) ?? null;
  const activeSelectedStation = isDualMode && activeOfficeSlot === 'B' ? selectedStationB : selectedStationA;
  const activeSelectedPlaceLabel =
    isDualMode && activeOfficeSlot === 'B' ? selectedPlaceLabelB : selectedPlaceLabel;
  const activeSlotPresetId = isDualMode && activeOfficeSlot === 'B' ? activePresetIdB : activePresetId;

  const [shortlistEntries, setShortlistEntries] = useState<ShortlistEntry[]>(() => loadShortlist());
  const [sharedShortlistItems, setSharedShortlistItems] = useState<SharedShortlistItem[]>(
    () => initialSearch.sharedShortlist ?? []
  );
  const [shortlistOpen, setShortlistOpen] = useState(
    () => Boolean(initialSearch.sharedShortlist && initialSearch.sharedShortlist.length > 0)
  );
  const [sweetSpotOpen, setSweetSpotOpen] = useState(false);
  const [neighborhoodOpen, setNeighborhoodOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; tick: number } | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const showToast = useCallback(
    (text: string, actionLabel?: string, onAction?: () => void) => {
      setToast({ id: Date.now(), text, actionLabel, onAction });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const savedIds = useMemo(
    () => new Set(shortlistEntries.map((entry) => entry.id)),
    [shortlistEntries]
  );
  const savedNotesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of shortlistEntries) {
      if (entry.note.trim()) map.set(entry.id, entry.note.trim());
    }
    return map;
  }, [shortlistEntries]);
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
    () => ({ office, officeB, filters, sortMode, originLines, searchQuery, refreshTick }),
    [office, officeB, filters, sortMode, originLines, searchQuery, refreshTick]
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
    completedSearch?.request.officeB === officeB &&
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
  const completedOfficeB =
    officeB && completedSearch?.request.officeB === officeB
      ? completedSearch.data?.office_b
      : undefined;
  const compareLat = completedOffice?.lat ?? Number(office.lat.toFixed(5));
  const compareLng = completedOffice?.lng ?? Number(office.lng.toFixed(5));
  const compareLatB = officeB
    ? (completedOfficeB?.lat ?? Number(officeB.lat.toFixed(5)))
    : null;
  const compareLngB = officeB
    ? (completedOfficeB?.lng ?? Number(officeB.lng.toFixed(5)))
    : null;
  const compareRequest = useMemo(() => {
    if (!compareOpen || compareIds.length < 2) return null;
    return {
      office: { lat: compareLat, lng: compareLng },
      officeB:
        compareLatB !== null && compareLngB !== null
          ? { lat: compareLatB, lng: compareLngB }
          : null,
      workdays: filters.workdays,
      walkMaxM: filters.walkMaxM,
      listingIds: compareIds,
      routes: useSelectedRoutes
        ? comparePicks.filter((pick) => pick.origin_station_id && pick.dest_station_id)
        : [],
      refreshTick,
    };
  }, [
    compareOpen, compareIds, compareLat, compareLng, compareLatB, compareLngB,
    filters.workdays, filters.walkMaxM, comparePicks, refreshTick, useSelectedRoutes,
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
    officeB,
    activePresetIdB,
    placeLabelB: selectedPlaceLabelB,
    stationIdB: selectedStationIdB,
    filters,
    sortMode,
    originLines: appliedOriginLines,
    query: searchQuery,
    comparePicks,
    compareOpen,
    useSelectedRoutes,
  }), [
    office, activePresetId, selectedPlaceLabel, selectedStationId,
    officeB, activePresetIdB, selectedPlaceLabelB, selectedStationIdB,
    filters, sortMode, appliedOriginLines, searchQuery, comparePicks, compareOpen, useSelectedRoutes,
  ]);
  const [shareFeedback, setShareFeedback] = useState<{ url: string; status: 'copied' | 'failed' } | null>(null);
  const shareStatus = shareFeedback?.url === shareUrl.href ? shareFeedback.status : 'idle';

  const [reportListing, setReportListing] = useState<ListingResult | null>(null);
  const [reportInitialRent, setReportInitialRent] = useState<number | null>(null);

  useEffect(() => {
    saveShortlist(shortlistEntries);
  }, [shortlistEntries]);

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
    const { office, officeB, filters, sortMode, originLines, searchQuery } = searchRequest;
    const timer = window.setTimeout(() => {
      searchCommute(office, officeB, filters, sortMode, originLines, searchQuery, controller.signal)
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
    const { office, officeB, workdays, walkMaxM, listingIds, routes } = compareRequest;
    compareListings(office, officeB, workdays, walkMaxM, listingIds, routes, controller.signal)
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

  const handleToggleDualMode = useCallback((enabled: boolean) => {
    if (!enabled) {
      setOfficeB(null);
      setActivePresetIdB(null);
      setSelectedPlaceLabelB(null);
      setSelectedStationIdB(null);
      setActiveOfficeSlot('A');
      return;
    }
    if (!officeB) {
      const nearSilom =
        Math.hypot(office.lat - DEFAULT_OFFICE_B_SILOM.lat, office.lng - DEFAULT_OFFICE_B_SILOM.lng) <
        0.012;
      if (nearSilom) {
        setOfficeB(DEFAULT_OFFICE_B_RAMA9);
        setActivePresetIdB('rama9');
      } else {
        setOfficeB(DEFAULT_OFFICE_B_SILOM);
        setActivePresetIdB('silom');
      }
      setSelectedPlaceLabelB(null);
      setSelectedStationIdB(null);
      setActiveOfficeSlot('B');
    }
  }, [office.lat, office.lng, officeB]);

  const handleSwapOffices = useCallback(() => {
    if (!officeB) return;
    const prevA = {
      office,
      preset: activePresetId,
      label: selectedPlaceLabel,
      station: selectedStationId,
    };
    setOffice(officeB);
    setActivePresetId(activePresetIdB);
    setSelectedPlaceLabel(selectedPlaceLabelB);
    setSelectedStationId(selectedStationIdB);

    setOfficeB(prevA.office);
    setActivePresetIdB(prevA.preset);
    setSelectedPlaceLabelB(prevA.label);
    setSelectedStationIdB(prevA.station);
  }, [
    office,
    activePresetId,
    selectedPlaceLabel,
    selectedStationId,
    officeB,
    activePresetIdB,
    selectedPlaceLabelB,
    selectedStationIdB,
  ]);

  const handleSelectPreset = useCallback((preset: OfficePreset) => {
    if (isDualMode && activeOfficeSlot === 'B') {
      setActivePresetIdB(preset.id);
      setSelectedPlaceLabelB(null);
      setSelectedStationIdB(null);
      setOfficeB({ lat: preset.lat, lng: preset.lng });
      return;
    }
    setActivePresetId(preset.id);
    setSelectedPlaceLabel(null);
    setSelectedStationId(null);
    handleChangeOffice({ lat: preset.lat, lng: preset.lng });
  }, [isDualMode, activeOfficeSlot, handleChangeOffice]);

  const handleSelectPlace = useCallback((place: PlaceResult) => {
    if (isDualMode && activeOfficeSlot === 'B') {
      setActivePresetIdB(null);
      setSelectedStationIdB(null);
      setSelectedPlaceLabelB(place.name);
      setOfficeB({ lat: place.lat, lng: place.lng });
      return;
    }
    setActivePresetId(null);
    setSelectedStationId(null);
    setSelectedPlaceLabel(place.name);
    handleChangeOffice({ lat: place.lat, lng: place.lng });
  }, [isDualMode, activeOfficeSlot, handleChangeOffice]);

  const handleSelectStation = useCallback((station: Station) => {
    const meta = getLineMeta(station.line_code);
    const code = getStationShortCode(station.id);
    const label = `${meta.shortLabelTH} · ${station.name_th} (${code})`;
    if (isDualMode && activeOfficeSlot === 'B') {
      setActivePresetIdB(null);
      setSelectedStationIdB(station.id);
      setSelectedPlaceLabelB(label);
      setOfficeB({ lat: station.lat, lng: station.lng });
    } else {
      setActivePresetId(null);
      setSelectedStationId(station.id);
      setSelectedPlaceLabel(label);
      handleChangeOffice({ lat: station.lat, lng: station.lng });
    }
    setLineHighlight((prev) => ({
      lines: [normalizeLineKey(station.line_code)],
      inspected: prev.inspected,
      fitTick: prev.fitTick,
      filterOnly: false,
    }));
  }, [isDualMode, activeOfficeSlot, handleChangeOffice]);

  const handleMoveOffice = useCallback((next: OfficePoint) => {
    setActivePresetId(null);
    setSelectedPlaceLabel(null);
    setSelectedStationId(null);
    handleChangeOffice(next);
  }, [handleChangeOffice]);

  const handleMoveOfficeB = useCallback((next: OfficePoint) => {
    setActivePresetIdB(null);
    setSelectedPlaceLabelB(null);
    setSelectedStationIdB(null);
    setOfficeB(next);
  }, []);

  const handleLocateUser = useCallback((next: OfficePoint) => {
    if (isDualMode && activeOfficeSlot === 'B') {
      setActivePresetIdB(null);
      setSelectedStationIdB(null);
      setSelectedPlaceLabelB('ตำแหน่งปัจจุบันของฉัน');
      setOfficeB(next);
      return;
    }
    setActivePresetId(null);
    setSelectedStationId(null);
    setSelectedPlaceLabel('ตำแหน่งปัจจุบันของฉัน');
    handleChangeOffice(next);
  }, [isDualMode, activeOfficeSlot, handleChangeOffice]);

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
    showToast(t('รีเซ็ตตัวกรองทั้งหมดแล้ว', 'All filters reset'));
  }, [showToast, t]);

  const handleApplyQuickScenario = useCallback(
    (scenario: 'fast20' | 'budget12k' | 'walkableCondo' | 'coupleHub') => {
      if (scenario === 'fast20') {
        setFilters((prev) => ({ ...prev, maxMinutes: 20 }));
        showToast(t('กรองเฉพาะที่พักเดินทาง ≤ 20 นาที', 'Filtered to ≤ 20 min commute'));
      } else if (scenario === 'budget12k') {
        setFilters((prev) => ({ ...prev, maxTotalBudget: 12000 }));
        setSortMode('true_cost');
        showToast(t('คัดงบรวมเช่า + เดินทาง ≤ ฿12,000/ด.', 'Filtered total rent + commute ≤ ฿12,000/mo'));
      } else if (scenario === 'walkableCondo') {
        setFilters((prev) => ({ ...prev, propertyType: 'condo', walkMaxM: 500 }));
        showToast(t('คัดคอนโดเดินถึงรถไฟฟ้า ≤ 500 ม.', 'Filtered condos within 500m walk'));
      } else if (scenario === 'coupleHub') {
        setActivePresetId('silom');
        setSelectedPlaceLabel(null);
        setSelectedStationId(null);
        handleChangeOffice(DEFAULT_OFFICE_B_SILOM);
        setOfficeB(DEFAULT_OFFICE_B_RAMA9);
        setActivePresetIdB('rama9');
        setSelectedPlaceLabelB(null);
        setSelectedStationIdB(null);
        setActiveOfficeSlot('B');
        showToast(t('เปิดโหมดคู่รัก: สีลม + พระราม 9', 'Dual mode: Silom + Rama 9'));
      }
    },
    [handleChangeOffice, showToast, t]
  );

  // Global Escape key cleanly dismisses top-most modal or active map selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (shortlistOpen) {
        setShortlistOpen(false);
      } else if (neighborhoodOpen) {
        setNeighborhoodOpen(false);
      } else if (sweetSpotOpen) {
        setSweetSpotOpen(false);
      } else if (reportListing) {
        setReportListing(null);
      } else if (compareOpen) {
        setCompareOpen(false);
      } else if (lineHighlight.inspected) {
        setLineHighlight((prev) => ({ ...prev, inspected: null }));
      } else if (selectedListingId) {
        setSelectedListingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortlistOpen,
    neighborhoodOpen,
    sweetSpotOpen,
    reportListing,
    compareOpen,
    lineHighlight.inspected,
    selectedListingId,
  ]);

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

  const handleToggleSaveListing = useCallback((listing: ListingResult) => {
    const alreadySaved = savedIds.has(listing.id);
    setShortlistEntries((prev) => {
      if (prev.some((entry) => entry.id === listing.id)) {
        return prev.filter((entry) => entry.id !== listing.id);
      }
      return [listingToShortlistEntry(listing), ...prev];
    });
    const title = lang === 'en' ? listing.title_en || listing.title_th : listing.title_th;
    if (!alreadySaved) {
      showToast(
        t(`บันทึก ${title} แล้ว ❤️`, `Saved ${title} ❤️`),
        t('ดูรายการ', 'View saved'),
        () => setShortlistOpen(true)
      );
    }
  }, [savedIds, lang, showToast, t]);

  const handleUpdateShortlistNote = useCallback((id: string, note: string) => {
    setShortlistEntries((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, note } : entry))
    );
  }, []);

  const handleRemoveShortlist = useCallback((id: string) => {
    setShortlistEntries((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const handleClearShortlist = useCallback(() => {
    setShortlistEntries([]);
  }, []);

  const handleImportSharedShortlist = useCallback(() => {
    if (sharedShortlistItems.length === 0) return;
    setShortlistEntries((prev) => {
      const byId = new Map(prev.map((e) => [e.id, e]));
      for (const sh of sharedShortlistItems) {
        const live = displayedListings.find((l) => l.id === sh.id);
        const existing = byId.get(sh.id);
        if (existing) {
          if (sh.note && !existing.note) {
            byId.set(sh.id, { ...existing, note: sh.note });
          }
        } else if (live) {
          byId.set(sh.id, listingToShortlistEntry(live, sh.note));
        } else {
          byId.set(sh.id, {
            id: sh.id,
            title_th: `ที่พัก ${sh.id}`,
            title_en: '',
            property_type: 'condo',
            district: '',
            lat: office.lat,
            lng: office.lng,
            station_id: '',
            station_name_th: '',
            line_code: '',
            note: sh.note,
            saved_at: new Date().toISOString(),
          });
        }
      }
      return Array.from(byId.values());
    });
    setSharedShortlistItems([]);
  }, [sharedShortlistItems, displayedListings, office.lat, office.lng]);

  const handleFocusListing = useCallback((target: ListingResult | ShortlistEntry) => {
    setSelectedListingId(target.id);
    setFocusTarget((prev) => ({
      lat: target.lat,
      lng: target.lng,
      tick: (prev?.tick ?? 0) + 1,
    }));
    setMobileTab('map');
  }, []);

  const handleSelectNeighborhoodStation = useCallback(
    (station: Station) => {
      const stationName = getStationDisplayName(station, lang);
      setNeighborhoodOpen(false);
      setQuery(stationName);
      setFocusTarget((prev) => ({
        lat: station.lat,
        lng: station.lng,
        tick: (prev?.tick ?? 0) + 1,
      }));
      setMobileTab('list');
      showToast(
        t(`กรองดูที่พักย่าน ${stationName} แล้ว`, `Filtered to ${stationName} area`),
        t('ล้าง', 'Clear'),
        () => setQuery('')
      );
    },
    [lang, showToast, t]
  );

  const handleCompareSaved = useCallback((ids: string[]) => {
    const picks = ids.slice(0, 3).map((id) => {
      const live = displayedListings.find((item) => item.id === id);
      return live
        ? routeSelection(live)
        : { listing_id: id, origin_station_id: '', dest_station_id: '' };
    });
    if (picks.length >= 2) {
      setComparePicks(picks);
      setCompareOpen(true);
    }
  }, [displayedListings]);

  const handleCopyShortlistShareUrl = useCallback(
    async (items: SharedShortlistItem[]): Promise<boolean> => {
      const url = buildSharedSearchUrl(new URL(window.location.href), {
        office,
        activePresetId,
        placeLabel: selectedPlaceLabel,
        stationId: selectedStationId,
        officeB,
        activePresetIdB,
        placeLabelB: selectedPlaceLabelB,
        stationIdB: selectedStationIdB,
        filters,
        sortMode,
        originLines: appliedOriginLines,
        query: searchQuery,
        comparePicks,
        compareOpen: false,
        useSelectedRoutes,
        sharedShortlist: items,
      }).href;
      try {
        await navigator.clipboard.writeText(url);
        return true;
      } catch {
        return false;
      }
    },
    [
      office,
      activePresetId,
      selectedPlaceLabel,
      selectedStationId,
      officeB,
      activePresetIdB,
      selectedPlaceLabelB,
      selectedStationIdB,
      filters,
      sortMode,
      appliedOriginLines,
      searchQuery,
      comparePicks,
      useSelectedRoutes,
    ]
  );

  const officeALabel = useMemo(() => {
    if (activePresetId) {
      const p = presets.find((item) => item.id === activePresetId);
      if (p) return getPresetDisplayName(p, lang);
    }
    if (selectedPlaceLabel) return selectedPlaceLabel;
    if (selectedStationA) return getStationDisplayName(selectedStationA, lang);
    const nearest = stationData?.nearest_office_stations?.[0];
    return nearest
      ? `${t('ใกล้', 'Near')} ${getStationDisplayName(nearest.station, lang)}`
      : t('หมุด A', 'Pin A');
  }, [activePresetId, presets, selectedPlaceLabel, selectedStationA, stationData, lang, t]);

  const officeBLabel = useMemo(() => {
    if (activePresetIdB) {
      const p = presets.find((item) => item.id === activePresetIdB);
      if (p) return getPresetDisplayName(p, lang);
    }
    if (selectedPlaceLabelB) return selectedPlaceLabelB;
    if (selectedStationB) return getStationDisplayName(selectedStationB, lang);
    const nearest = stationData?.nearest_office_b_stations?.[0];
    return nearest
      ? `${t('ใกล้', 'Near')} ${getStationDisplayName(nearest.station, lang)}`
      : t('หมุด B', 'Pin B');
  }, [activePresetIdB, presets, selectedPlaceLabelB, selectedStationB, stationData, lang, t]);

  const hasActiveFilters =
    filters.maxMinutes !== DEFAULT_FILTERS.maxMinutes ||
    filters.maxRent > 0 ||
    filters.maxTotalBudget > 0 ||
    filters.maxCommuteBudget !== DEFAULT_FILTERS.maxCommuteBudget ||
    filters.verifiedOnly !== DEFAULT_FILTERS.verifiedOnly ||
    filters.minWalkScore > 0 ||
    filters.maxConvM > 0 ||
    filters.maxMallM > 0 ||
    filters.maxParkM > 0 ||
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
        label:
          filters.propertyType === 'condo'
            ? t('เฉพาะคอนโด', 'Condos only')
            : t('เฉพาะอพาร์ตเมนต์', 'Apartments only'),
        onRemove: () => setFilters((prev) => ({ ...prev, propertyType: 'all' })),
      });
    }
    if (filters.maxRent > 0) {
      tags.push({
        key: 'rent',
        label: `${t('เช่า', 'Rent')} ≤ ฿${filters.maxRent.toLocaleString()}`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxRent: 0 })),
      });
    }
    if (filters.maxTotalBudget > 0) {
      tags.push({
        key: 'total-budget',
        label: `${t('รวม', 'Total')} ≤ ฿${filters.maxTotalBudget.toLocaleString()}${t('/ด.', '/mo')}`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxTotalBudget: 0 })),
      });
    }
    if (filters.minWalkScore > 0) {
      tags.push({
        key: 'walk-score',
        label: t(`ทำเลดี ≥${filters.minWalkScore}`, `Walk ≥${filters.minWalkScore}`),
        onRemove: () => setFilters((prev) => ({ ...prev, minWalkScore: 0 })),
      });
    }
    if (filters.maxConvM > 0) {
      tags.push({
        key: 'conv-m',
        label: t(`7-11 ≤${filters.maxConvM} ม.`, `7-11 ≤${filters.maxConvM}m`),
        onRemove: () => setFilters((prev) => ({ ...prev, maxConvM: 0 })),
      });
    }
    if (filters.maxMallM > 0) {
      tags.push({
        key: 'mall-m',
        label: t(
          `ใกล้ห้าง ≤${filters.maxMallM >= 1000 ? `${filters.maxMallM / 1000} กม.` : `${filters.maxMallM} ม.`}`,
          `Mall ≤${filters.maxMallM >= 1000 ? `${filters.maxMallM / 1000}km` : `${filters.maxMallM}m`}`
        ),
        onRemove: () => setFilters((prev) => ({ ...prev, maxMallM: 0 })),
      });
    }
    if (filters.maxParkM > 0) {
      tags.push({
        key: 'park-m',
        label: t(
          `ใกล้สวน ≤${filters.maxParkM >= 1000 ? `${filters.maxParkM / 1000} กม.` : `${filters.maxParkM} ม.`}`,
          `Park ≤${filters.maxParkM >= 1000 ? `${filters.maxParkM / 1000}km` : `${filters.maxParkM}m`}`
        ),
        onRemove: () => setFilters((prev) => ({ ...prev, maxParkM: 0 })),
      });
    }
    if (lineHighlight.filterOnly && lineHighlight.lines.length > 0) {
      const names = lineHighlight.lines
        .map((k) => {
          const meta = getLineMeta(k);
          return lang === 'en' ? meta.shortLabelEN : meta.shortLabelTH;
        })
        .join(', ');
      tags.push({
        key: 'lines',
        label: `${t('สาย', 'Line')}: ${names}`,
        onRemove: () => setLineHighlight((prev) => ({ ...prev, filterOnly: false })),
      });
    }
    if (filters.maxCommuteBudget > 0) {
      tags.push({
        key: 'commute-budget',
        label: `${t('เดินทาง', 'Fare')} ≤ ฿${filters.maxCommuteBudget.toLocaleString()}`,
        onRemove: () => setFilters((prev) => ({ ...prev, maxCommuteBudget: 0 })),
      });
    }
    if (filters.verifiedOnly) {
      tags.push({
        key: 'verified',
        label: t('เฉพาะผู้เช่ายืนยัน', 'Verified only'),
        onRemove: () => setFilters((prev) => ({ ...prev, verifiedOnly: false })),
      });
    }
    return tags;
  }, [
    filters.propertyType,
    filters.maxRent,
    filters.maxTotalBudget,
    filters.minWalkScore,
    filters.maxConvM,
    filters.maxMallM,
    filters.maxParkM,
    lineHighlight.filterOnly,
    lineHighlight.lines,
    filters.maxCommuteBudget,
    filters.verifiedOnly,
    lang,
    t,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 lg:flex-row">
      {/* Compact Mobile Top Context Bar (< lg screens) */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white px-3 py-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('filters')}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
            <MapPin className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-slate-900">
              {isDualMode ? `${officeALabel} + ${officeBLabel}` : officeALabel}
            </div>
            <div className="text-[10px] text-slate-500 tabular-nums">
              ≤ {filters.maxMinutes} {t('น.', 'm')} · {displayedTotalCount.toLocaleString()} {t('ที่พัก', 'places')}
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setSweetSpotOpen(true)}
            aria-label={t('กราฟจุดคุ้มค่า', 'Sweet-Spot Chart')}
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700"
          >
            <TrendingDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setNeighborhoodOpen(true)}
            aria-label={t('เทียบย่าน / สถานี', 'Neighborhood Ranking')}
            className="rounded-lg border border-indigo-200 bg-indigo-50 p-1.5 text-indigo-700"
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShortlistOpen(true)}
            aria-label={t('ที่บันทึกไว้', 'Saved')}
            className="relative rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600"
          >
            <Heart className={`h-3.5 w-3.5 ${shortlistEntries.length > 0 ? 'fill-rose-500' : ''}`} />
            {shortlistEntries.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                {shortlistEntries.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'th' ? 'en' : 'th')}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700"
          >
            {lang === 'th' ? 'EN' : 'TH'}
          </button>
        </div>
      </header>

      {/* Left Sidebar: Presets, Station Search & Filters */}
      <div
        className={`${
          mobileTab === 'filters' ? 'flex flex-1 min-h-0' : 'hidden'
        } lg:flex lg:flex-none lg:h-full`}
      >
        <FilterSidebar
          presets={presets}
          activePresetId={activeSlotPresetId}
          onSelectPreset={handleSelectPreset}
          selectedPlaceLabel={activeSelectedPlaceLabel}
          selectedStation={activeSelectedStation}
          isDualMode={isDualMode}
          activeOfficeSlot={activeOfficeSlot}
          onToggleDualMode={handleToggleDualMode}
          onChangeActiveOfficeSlot={setActiveOfficeSlot}
          onSwapOffices={handleSwapOffices}
          officeALabel={officeALabel}
          officeBLabel={officeBLabel}
          stations={allStations}
          onSelectPlace={handleSelectPlace}
          onSelectStation={handleSelectStation}
          filters={filters}
          onChangeFilters={setFilters}
          onApplyQuickScenario={handleApplyQuickScenario}
          onResetFilters={handleResetFilters}
          hasActiveFilters={hasActiveFilters}
          nearestStations={stationData?.nearest_office_stations ?? []}
          nearestStationsB={stationData?.nearest_office_b_stations ?? []}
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
          officeB={officeB}
          activeOfficeSlot={activeOfficeSlot}
          onMoveOffice={handleMoveOffice}
          onMoveOfficeB={handleMoveOfficeB}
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
          selectedStationId={isDualMode && activeOfficeSlot === 'B' ? selectedStationIdB : selectedStationId}
          reachableStations={stationData?.reachable_stations ?? EMPTY_REACHABLE_STATIONS}
          listings={displayedListings}
          selectedListingId={selectedListingId}
          onSelectListing={handleSelectListing}
          onClearSelectedListing={() => setSelectedListingId(null)}
          compareIds={compareIds}
          onToggleCompare={handleToggleCompare}
          savedIds={savedIds}
          onToggleSave={handleToggleSaveListing}
          loading={loading}
          totalListingsCount={displayedTotalCount}
          walkMaxM={filters.walkMaxM}
          focusTarget={focusTarget}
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
          savedIds={savedIds}
          savedNotesById={savedNotesById}
          savedCount={shortlistEntries.length}
          onToggleSave={handleToggleSaveListing}
          onOpenShortlist={() => setShortlistOpen(true)}
          onOpenSweetSpot={() => setSweetSpotOpen(true)}
          onOpenNeighborhoods={() => setNeighborhoodOpen(true)}
          onResetFilters={handleResetFilters}
          onExpandCommuteTime={() => setFilters((prev) => ({ ...prev, maxMinutes: 45 }))}
          maxMinutes={filters.maxMinutes}
          isDualMode={isDualMode}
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
          <span>{t('แผนที่', 'Map')}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('list')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
            mobileTab === 'list' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
          }`}
        >
          <List className="h-4 w-4" />
          <span>
            {t('ที่พัก', 'Places')}
            {searchData && ` (${displayedTotalCount.toLocaleString()})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('filters')}
          className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
            mobileTab === 'filters' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>{t('ตัวกรอง', 'Filters')}</span>
          {hasActiveFilters && (
            <span className="absolute right-6 top-1.5 h-2 w-2 rounded-full bg-indigo-600" />
          )}
        </button>
      </nav>

      {/* Lazy-loaded Modals (zero initial bundle overhead until opened) */}
      <Suspense fallback={null}>
        {compareOpen && (
          <CompareModal
            open={compareOpen}
            loading={comparison === null}
            error={comparison?.error ?? null}
            data={comparison?.data ?? null}
            useSelectedRoutes={useSelectedRoutes}
            onChangeUseSelectedRoutes={setUseSelectedRoutes}
            onClose={() => setCompareOpen(false)}
            onShare={handleShare}
            shareStatus={shareStatus}
            onSharePrice={handleSharePriceFromCompare}
          />
        )}

        {reportListing && (
          <PriceReportModal
            listing={reportListing}
            initialRent={reportInitialRent}
            onClose={() => setReportListing(null)}
            onSubmitted={handlePriceReported}
          />
        )}

        {sweetSpotOpen && (
          <SweetSpotChartModal
            open={sweetSpotOpen}
            listings={displayedListings}
            isDualMode={isDualMode}
            savedIds={savedIds}
            onSelectListing={handleFocusListing}
            onToggleSave={handleToggleSaveListing}
            onClose={() => setSweetSpotOpen(false)}
          />
        )}

        {neighborhoodOpen && (
          <NeighborhoodRankingModal
            open={neighborhoodOpen}
            listings={displayedListings}
            reachableStations={stationData?.reachable_stations ?? EMPTY_REACHABLE_STATIONS}
            isDualMode={isDualMode}
            officeALabel={officeALabel}
            officeBLabel={officeBLabel}
            onSelectStationArea={handleSelectNeighborhoodStation}
            onClose={() => setNeighborhoodOpen(false)}
          />
        )}

        {shortlistOpen && (
          <ShortlistModal
            open={shortlistOpen}
            entries={shortlistEntries}
            sharedItems={sharedShortlistItems}
            liveListings={displayedListings}
            isDualMode={isDualMode}
            onUpdateNote={handleUpdateShortlistNote}
            onRemove={handleRemoveShortlist}
            onClearAll={handleClearShortlist}
            onImportShared={handleImportSharedShortlist}
            onDismissShared={() => setSharedShortlistItems([])}
            onFocusListing={handleFocusListing}
            onCompareSaved={handleCompareSaved}
            onCopyShareUrl={handleCopyShortlistShareUrl}
            onClose={() => setShortlistOpen(false)}
          />
        )}
      </Suspense>
      {/* Friendly Floating Action Toast */}
      {toast && (
        <div
          role="status"
          className="bkk-animate-in fixed bottom-16 left-1/2 z-[1100] flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-slate-700/80 bg-slate-900/95 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-md lg:bottom-5"
        >
          <span className="max-w-[260px] truncate">{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
              className="shrink-0 rounded-full bg-indigo-500 px-2.5 py-0.5 text-[11px] font-bold text-white transition hover:bg-indigo-400"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Close notification"
            className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
