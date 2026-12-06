import type {
  CompareResponse,
  CompareRouteSelection,
  ListPriceReportsResponse,
  OfficePoint,
  OfficePreset,
  SearchFilters,
  SearchResponse,
  SortMode,
  SubmitPriceReportRequest,
  SubmitPriceReportResponse,
  TelemetryInfo,
  TransitNetworkResponse,
} from '../types/commute';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export async function fetchPresets(): Promise<OfficePreset[]> {
  const res = await fetch(`${API_BASE}/api/presets`);
  if (!res.ok) {
    throw new Error(`Failed to load presets (${res.status})`);
  }
  const data = (await res.json()) as { presets: OfficePreset[] };
  return data.presets;
}

export async function fetchTransitNetwork(): Promise<TransitNetworkResponse> {
  const res = await fetch(`${API_BASE}/api/transit/network`);
  if (!res.ok) {
    throw new Error(`Failed to load transit network (${res.status})`);
  }
  return (await res.json()) as TransitNetworkResponse;
}

export async function searchCommute(
  office: OfficePoint,
  officeB: OfficePoint | null,
  filters: SearchFilters,
  sort: SortMode,
  originLines: string,
  query: string,
  signal: AbortSignal
): Promise<{ data: SearchResponse; telemetry: TelemetryInfo }> {
  const qs = new URLSearchParams({
    lat: office.lat.toFixed(5),
    lng: office.lng.toFixed(5),
    max_minutes: String(filters.maxMinutes),
    max_rent: String(filters.maxRent),
    max_total_budget: String(filters.maxTotalBudget),
    max_commute_budget: String(filters.maxCommuteBudget),
    verified_only: filters.verifiedOnly ? 'true' : 'false',
    workdays: String(filters.workdays),
    walk_max_m: String(filters.walkMaxM),
    sort,
    limit: '1200',
  });
  if (officeB) {
    qs.set('lat_b', officeB.lat.toFixed(5));
    qs.set('lng_b', officeB.lng.toFixed(5));
  }
  if (filters.propertyType !== 'all') qs.set('property_type', filters.propertyType);
  if (filters.minWalkScore > 0) qs.set('min_walk_score', String(filters.minWalkScore));
  if (filters.maxConvM > 0) qs.set('max_conv_m', String(filters.maxConvM));
  if (filters.maxMallM > 0) qs.set('max_mall_m', String(filters.maxMallM));
  if (filters.maxParkM > 0) qs.set('max_park_m', String(filters.maxParkM));
  if (originLines) qs.set('origin_lines', originLines);
  if (query) qs.set('q', query);

  const res = await fetch(`${API_BASE}/api/commute/search?${qs.toString()}`, { signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Search failed (${res.status})`);
  }

  const rawCache = res.headers.get('X-Cache');
  const cacheStatus: TelemetryInfo['cacheStatus'] =
    rawCache === 'HIT' || rawCache === 'MISS' ? rawCache : 'UNKNOWN';
  const queryTimeMs = res.headers.get('X-Query-Time-Ms') || '—';

  const data = (await res.json()) as SearchResponse;
  return {
    data,
    telemetry: { cacheStatus, queryTimeMs },
  };
}

export async function compareListings(
  office: OfficePoint,
  officeB: OfficePoint | null,
  workdays: number,
  walkMaxM: number,
  listingIds: string[],
  routeSelections: CompareRouteSelection[],
  signal: AbortSignal
): Promise<CompareResponse> {
  const res = await fetch(`${API_BASE}/api/commute/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      office,
      office_b: officeB ?? undefined,
      workdays,
      walk_max_m: walkMaxM,
      listing_ids: listingIds,
      route_selections: routeSelections.length > 0 ? routeSelections : undefined,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.code === 'route_unavailable') {
      throw new Error('เส้นทางที่บันทึกไว้ใช้ไม่ได้แล้ว ลองเลือกคำนวณเส้นทางใหม่');
    }
    throw new Error(body.error || `Compare failed (${res.status})`);
  }
  return (await res.json()) as CompareResponse;
}

export async function fetchPriceReports(
  listingId: string
): Promise<ListPriceReportsResponse> {
  const res = await fetch(
    `${API_BASE}/api/listings/${encodeURIComponent(listingId)}/price-reports`
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load price reports (${res.status})`);
  }
  return (await res.json()) as ListPriceReportsResponse;
}

export async function submitPriceReport(
  listingId: string,
  payload: SubmitPriceReportRequest
): Promise<SubmitPriceReportResponse> {
  const res = await fetch(
    `${API_BASE}/api/listings/${encodeURIComponent(listingId)}/price-reports`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `ไม่สามารถส่งรายงานราคาได้ (${res.status})`);
  }
  return (await res.json()) as SubmitPriceReportResponse;
}
