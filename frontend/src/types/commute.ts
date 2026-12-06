export type OperatorCode =
  | 'BTS'
  | 'BTS_GOLD'
  | 'MRT'
  | 'MRT_YL'
  | 'MRT_PK'
  | 'ARL'
  | 'SRT_RED';

export const OPERATOR_LABEL: Record<OperatorCode, string> = {
  BTS: 'BTS',
  BTS_GOLD: 'BTS สีทอง',
  MRT: 'MRT',
  MRT_YL: 'MRT เหลือง',
  MRT_PK: 'MRT ชมพู',
  ARL: 'ARL',
  SRT_RED: 'SRT แดง',
};

export const OPERATOR_PILL_STYLE: Record<OperatorCode, string> = {
  BTS: 'bg-lime-100 text-lime-800',
  BTS_GOLD: 'bg-amber-100 text-amber-900',
  MRT: 'bg-sky-100 text-sky-800',
  MRT_YL: 'bg-yellow-100 text-yellow-900',
  MRT_PK: 'bg-pink-100 text-pink-800',
  ARL: 'bg-rose-100 text-rose-800',
  SRT_RED: 'bg-red-100 text-red-800',
};

export type SortMode = 'time' | 'commute_cost' | 'true_cost' | 'walkability';
export type PropertyTypeFilter = 'all' | 'condo' | 'apartment';

export interface OfficePreset {
  id: string;
  name_th: string;
  name_en: string;
  subtitle_th: string;
  lat: number;
  lng: number;
  nearest_hint: string;
}

export interface Station {
  id: string;
  name_th: string;
  name_en: string;
  line_code: string;
  operator: OperatorCode;
  is_extension: boolean;
  lat: number;
  lng: number;
  portal_condo_url?: string;
  portal_apt_url?: string;
}

export interface NetworkEdge {
  from: string;
  to: string;
  line_code?: string;
  travel_minutes: number;
  is_transfer: boolean;
}

export interface TransitNetworkResponse {
  stations: Station[];
  edges: NetworkEdge[];
}

export interface NearestStation {
  station: Station;
  distance_m: number;
}

export interface FareLeg {
  operator: OperatorCode;
  from_station_id: string;
  to_station_id: string;
  hops: number;
  has_extension: boolean;
  fare_thb: number;
}

export interface RouteResult {
  origin_id: string;
  dest_id: string;
  station_ids: string[];
  rail_minutes: number;
  transfer_count: number;
  transfer_minutes: number;
  total_rail_minutes: number;
  fare_thb: number;
  legs: FareLeg[];
}

export interface AccessLeg {
  distance_m: number;
  mode: 'walk' | 'win';
  minutes: number;
  one_way_cost_thb: number;
  distance_source?: 'osrm_foot' | 'estimated_detour' | 'straight_line';
}

export interface CommuteCostSummary {
  one_way_minutes: number;
  one_way_fare_thb: number;
  one_way_feeder_thb: number;
  monthly_rail_thb: number;
  monthly_feeder_thb: number;
  monthly_commute_thb: number;
  true_monthly_cost_thb: number;
  monthly_commute_hours: number;
}

export type ZoneColor = 'green' | 'yellow' | 'orange' | 'red';

export interface StationRentBenchmark {
  station_id?: string;
  property_type?: 'condo' | 'apartment';
  sample_count: number;
  p25_monthly_thb: number;
  median_monthly_thb: number;
  p75_monthly_thb: number;
  snapshot_date?: string;
  source: string; // "PropertyHub" or "RentHub"
  source_url?: string;
}

export interface StationPortalPrices {
  condo?: StationRentBenchmark;
  apartment?: StationRentBenchmark;
}

export interface ReachableStation {
  station: Station;
  zone_color: ZoneColor;
  commute_minutes: number;
  commute_b_minutes?: number;
  one_way_fare_thb: number;
  transfers: number;
  route: RouteResult;
  office_access: AccessLeg;
  station_portal_prices?: StationPortalPrices;
}

export interface CommuterLeg {
  origin_station: Station;
  dest_station: Station;
  home_access: AccessLeg;
  office_access: AccessLeg;
  route: RouteResult;
  cost: CommuteCostSummary;
  zone_color: ZoneColor;
}

export interface BuildingAmenities {
  score: number;
  conv_m?: number;
  conv_th?: string;
  conv_en?: string;
  conv_lat?: number;
  conv_lng?: number;
  conv_500m?: number;
  super_m?: number;
  super_th?: string;
  super_en?: string;
  super_lat?: number;
  super_lng?: number;
  mall_m?: number;
  mall_th?: string;
  mall_en?: string;
  mall_lat?: number;
  mall_lng?: number;
  park_m?: number;
  park_th?: string;
  park_en?: string;
  park_lat?: number;
  park_lng?: number;
  hosp_m?: number;
  hosp_th?: string;
  hosp_en?: string;
  hosp_lat?: number;
  hosp_lng?: number;
}

export type PriceTier = 'verified' | 'portal_building' | 'market_har' | 'market_kaggle' | 'none';

export interface ListingResult {
  id: string;
  osm_id?: string;
  title_th: string;
  title_en: string;
  property_type: 'condo' | 'apartment';
  district: string;
  monthly_rent_thb: number; // >0 ONLY when price_status === 'verified'
  estimated_rent_thb?: number;
  monthly_total_thb?: number; // Building rent (verified or market median) plus commute
  estimated_rent_min_thb?: number;
  estimated_rent_max_thb?: number;
  price_source?: string;
  portal_sample_count?: number;
  portal_updated_at?: string;
  price_status: 'verified' | 'unverified';
  price_tier?: PriceTier;
  station_rent_benchmark?: StationRentBenchmark;
  data_source?: string;
  listing_url?: string;
  listing_url_label?: string;
  verified_rent_median_thb?: number;
  verified_report_count: number;
  latest_report_month?: string;
  latest_source_url?: string;
  room_size_sqm: number;
  bedrooms: number;
  lat: number;
  lng: number;
  origin_station: Station;
  dest_station: Station;
  home_access: AccessLeg;
  office_access: AccessLeg;
  route: RouteResult;
  cost: CommuteCostSummary;
  zone_color: ZoneColor;
  amenities?: BuildingAmenities;
  // Populated when searching with Dual-Destination (Couple / Roommate) mode
  commute_b?: CommuterLeg;
  combined_monthly_commute_thb?: number;
  combined_monthly_total_thb?: number;
  avg_one_way_minutes?: number;
  max_one_way_minutes?: number;
  commute_time_diff_minutes?: number;
}

export interface OfficePoint {
  lat: number;
  lng: number;
}

export interface SearchFilters {
  maxMinutes: number;
  maxRent: number;
  maxTotalBudget: number; // 0 = unlimited; monthly rent + commute in THB
  maxCommuteBudget: number; // 0 = unlimited; factual monthly rail+feeder budget in THB
  propertyType: PropertyTypeFilter;
  verifiedOnly: boolean;
  minWalkScore: number; // 0 = any; 0-100 minimum OSM walkability score
  maxConvM: number; // 0 = any; max meters to nearest convenience store (7-11 etc.)
  maxMallM: number; // 0 = any; max meters to nearest mall
  maxParkM: number; // 0 = any; max meters to nearest park
  workdays: number;
  walkMaxM: number;
}

export interface SearchResponse {
  office: OfficePoint;
  office_b?: OfficePoint;
  params: {
    max_minutes: number;
    max_budget: number;
    max_rent?: number;
    max_total_budget?: number;
    max_commute_budget: number;
    property_type?: '' | Exclude<PropertyTypeFilter, 'all'>;
    origin_lines?: string[];
    q?: string;
    verified_only: boolean;
    min_walk_score?: number;
    max_conv_m?: number;
    max_mall_m?: number;
    max_park_m?: number;
    workdays: number;
    walk_max_m: number;
    sort: SortMode;
    limit: number;
  };
  detour_factor: number;
  total_listings_count: number;
  returned_listings_count: number;
  nearest_office_stations: NearestStation[];
  nearest_office_b_stations?: NearestStation[];
  reachable_stations: ReachableStation[];
  listings: ListingResult[];
}

export interface CompareRouteSelection {
  listing_id: string;
  origin_station_id: string;
  dest_station_id: string;
}

export interface CompareSummary {
  lowest_true_cost_id: string;
  lowest_commute_cost_id: string;
  fastest_commute_id: string;
  max_monthly_savings_thb: number;
  max_monthly_commute_savings_thb: number;
  max_monthly_hours_saved: number;
}

export interface CompareResponse {
  office: OfficePoint;
  office_b?: OfficePoint;
  workdays: number;
  walk_max_m: number;
  nearest_office_stations: NearestStation[];
  nearest_office_b_stations?: NearestStation[];
  items: ListingResult[];
  summary: CompareSummary;
}

export interface TelemetryInfo {
  cacheStatus: 'HIT' | 'MISS' | 'UNKNOWN';
  queryTimeMs: string;
}

export type RoomType = 'studio' | '1br' | '2br' | 'dorm';

export interface PriceReportRecord {
  id: number;
  listing_id: string;
  monthly_rent_thb: number;
  room_size_sqm: number;
  room_type: RoomType;
  reported_month: string;
  note?: string;
  source_url?: string;
  is_outlier: boolean;
  created_at: string;
}

export interface VerifiedPriceStats {
  median_rent_thb: number;
  min_rent_thb: number;
  max_rent_thb: number;
  report_count: number;
  latest_report_month: string;
  latest_source_url?: string;
}

export interface ListPriceReportsResponse {
  listing_id: string;
  price_status: 'verified' | 'unverified';
  stats: VerifiedPriceStats;
  reports: PriceReportRecord[];
}

export interface SubmitPriceReportRequest {
  monthly_rent_thb: number;
  room_size_sqm: number;
  room_type: RoomType;
  reported_month: string;
  note?: string;
  source_url?: string;
}

export interface SubmitPriceReportResponse {
  report: PriceReportRecord;
  stats: VerifiedPriceStats;
  price_status: 'verified' | 'unverified';
  message: string;
}
