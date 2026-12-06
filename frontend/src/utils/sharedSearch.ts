import type { OfficePoint, SearchFilters, SortMode } from '../types/commute';
import { TRANSIT_LINE_MAP, type TransitLineKey } from './transitLines';

export const SHARED_SEARCH_QUERY_LIMIT = 100;

export interface SharedSearchState {
  office: OfficePoint;
  activePresetId: string | null;
  placeLabel: string | null;
  stationId: string | null;
  filters: SearchFilters;
  sortMode: SortMode;
  originLines: TransitLineKey[];
  query: string;
  comparePicks: { listing_id: string; origin_station_id: string; dest_station_id: string }[];
  compareOpen: boolean;
  useSelectedRoutes: boolean;
}

const SHARED_VERSION = '1';
const SHARED_PARAMS = [
  'cm_v', 'cm_lat', 'cm_lng', 'cm_preset', 'cm_place', 'cm_station', 'cm_minutes',
  'cm_rent', 'cm_total', 'cm_commute', 'cm_type', 'cm_verified', 'cm_days', 'cm_walk',
  'cm_sort', 'cm_lines', 'cm_query', 'cm_pick', 'cm_compare', 'cm_routes',
];

function readNumber(value: string | null, min: number, max: number, integer = true): number | null {
  if (!value || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  if (integer && !Number.isSafeInteger(number)) return null;
  return number >= min && number <= max ? number : null;
}

function readID(value: string | null): string | null {
  return value && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value) ? value : null;
}

function cleanText(value: string | null, limit: number): string {
  const text = (value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();
  return Array.from(text).slice(0, limit).join('');
}

function readLines(value: string | null): TransitLineKey[] {
  const lines = (value ?? '').split(',').filter((line): line is TransitLineKey =>
    Object.prototype.hasOwnProperty.call(TRANSIT_LINE_MAP, line)
  );
  return [...new Set(lines)];
}

function readPicks(values: string[]): SharedSearchState['comparePicks'] {
  const picks: SharedSearchState['comparePicks'] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const [listing, origin, dest, extra] = value.split(',');
    const listingID = readID(listing);
    if (!listingID || seen.has(listingID) || extra !== undefined) continue;
    if (origin !== undefined && dest === undefined) continue;
    const originID = readID(origin ?? null);
    const destID = readID(dest ?? null);
    if ((origin || dest) && (!originID || !destID)) continue;
    picks.push({ listing_id: listingID, origin_station_id: originID ?? '', dest_station_id: destID ?? '' });
    seen.add(listingID);
    if (picks.length === 3) break;
  }
  return picks;
}

export function parseSharedSearch(url: URL, defaults: SharedSearchState): SharedSearchState | null {
  const params = url.searchParams;
  if (params.get('cm_v') !== SHARED_VERSION) return null;

  const lat = readNumber(params.get('cm_lat'), 13.45, 14.12, false);
  const lng = readNumber(params.get('cm_lng'), 100.25, 100.98, false);
  const hasOffice = lat !== null && lng !== null;
  const propertyType = params.get('cm_type');
  const verifiedOnly = params.get('cm_verified');
  const sortMode = params.get('cm_sort');
  const comparePicks = readPicks(params.getAll('cm_pick'));

  return {
    office: hasOffice ? { lat, lng } : defaults.office,
    activePresetId: hasOffice ? readID(params.get('cm_preset')) : defaults.activePresetId,
    placeLabel: hasOffice ? cleanText(params.get('cm_place'), 160) || null : defaults.placeLabel,
    stationId: hasOffice ? readID(params.get('cm_station')) : defaults.stationId,
    filters: {
      maxMinutes: readNumber(params.get('cm_minutes'), 15, 60) ?? defaults.filters.maxMinutes,
      maxRent: readNumber(params.get('cm_rent'), 0, 50_000) ?? defaults.filters.maxRent,
      maxTotalBudget: readNumber(params.get('cm_total'), 0, Number.MAX_SAFE_INTEGER) ?? defaults.filters.maxTotalBudget,
      maxCommuteBudget: readNumber(params.get('cm_commute'), 0, 4_000) ?? defaults.filters.maxCommuteBudget,
      propertyType: propertyType === 'condo' || propertyType === 'apartment' || propertyType === 'all'
        ? propertyType : defaults.filters.propertyType,
      verifiedOnly: verifiedOnly === '1' || (verifiedOnly !== '0' && defaults.filters.verifiedOnly),
      workdays: readNumber(params.get('cm_days'), 1, 31) ?? defaults.filters.workdays,
      walkMaxM: readNumber(params.get('cm_walk'), 400, 1200) ?? defaults.filters.walkMaxM,
    },
    sortMode: sortMode === 'time' || sortMode === 'commute_cost' || sortMode === 'true_cost'
      ? sortMode : defaults.sortMode,
    originLines: readLines(params.get('cm_lines')),
    query: cleanText(params.get('cm_query'), SHARED_SEARCH_QUERY_LIMIT),
    comparePicks,
    compareOpen: comparePicks.length >= 2 && params.get('cm_compare') === '1',
    useSelectedRoutes: params.get('cm_routes') !== '0',
  };
}

export function buildSharedSearchUrl(url: URL, state: SharedSearchState): URL {
  const shared = new URL(url);
  const params = shared.searchParams;
  for (const key of SHARED_PARAMS) params.delete(key);

  const { office, filters } = state;
  params.set('cm_v', SHARED_VERSION);
  params.set('cm_lat', office.lat.toFixed(5));
  params.set('cm_lng', office.lng.toFixed(5));
  params.set('cm_minutes', String(filters.maxMinutes));
  params.set('cm_rent', String(filters.maxRent));
  params.set('cm_total', String(filters.maxTotalBudget));
  params.set('cm_commute', String(filters.maxCommuteBudget));
  params.set('cm_type', filters.propertyType);
  params.set('cm_verified', filters.verifiedOnly ? '1' : '0');
  params.set('cm_days', String(filters.workdays));
  params.set('cm_walk', String(filters.walkMaxM));
  params.set('cm_sort', state.sortMode);

  const optional = {
    cm_preset: readID(state.activePresetId),
    cm_place: cleanText(state.placeLabel, 160),
    cm_station: readID(state.stationId),
    cm_lines: readLines(state.originLines.join(',')).join(','),
    cm_query: cleanText(state.query, SHARED_SEARCH_QUERY_LIMIT),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value) params.set(key, value);
  }

  const picks = readPicks(state.comparePicks.map((pick) =>
    [pick.listing_id, pick.origin_station_id, pick.dest_station_id].join(',')
  ));
  for (const pick of picks) {
    const value = pick.origin_station_id
      ? `${pick.listing_id},${pick.origin_station_id},${pick.dest_station_id}`
      : pick.listing_id;
    params.append('cm_pick', value);
  }
  if (picks.length >= 2 && state.compareOpen) params.set('cm_compare', '1');
  if (!state.useSelectedRoutes) params.set('cm_routes', '0');

  return shared;
}
