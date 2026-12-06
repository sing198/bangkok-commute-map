import type { OfficePoint, SearchFilters, SortMode } from '../types/commute';
import { TRANSIT_LINE_MAP, type TransitLineKey } from './transitLines';

export const SHARED_SEARCH_QUERY_LIMIT = 100;

export interface SharedShortlistItem {
  id: string;
  note: string;
}

export interface SharedSearchState {
  office: OfficePoint;
  activePresetId: string | null;
  placeLabel: string | null;
  stationId: string | null;
  officeB: OfficePoint | null;
  activePresetIdB: string | null;
  placeLabelB: string | null;
  stationIdB: string | null;
  filters: SearchFilters;
  sortMode: SortMode;
  originLines: TransitLineKey[];
  query: string;
  comparePicks: { listing_id: string; origin_station_id: string; dest_station_id: string }[];
  compareOpen: boolean;
  useSelectedRoutes: boolean;
  sharedShortlist?: SharedShortlistItem[];
}

const SHARED_VERSION = '1';
const SHARED_PARAMS = [
  'cm_v', 'cm_lat', 'cm_lng', 'cm_preset', 'cm_place', 'cm_station',
  'cm_lat_b', 'cm_lng_b', 'cm_preset_b', 'cm_place_b', 'cm_station_b',
  'cm_minutes', 'cm_rent', 'cm_total', 'cm_commute', 'cm_type', 'cm_verified', 'cm_days', 'cm_walk',
  'cm_walk_score', 'cm_conv', 'cm_mall', 'cm_park',
  'cm_sort', 'cm_lines', 'cm_query', 'cm_pick', 'cm_compare', 'cm_routes', 'cm_sl',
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

function readShortlist(values: string[]): SharedShortlistItem[] {
  const items: SharedShortlistItem[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const colonIdx = raw.indexOf(':');
    const rawId = colonIdx >= 0 ? raw.slice(0, colonIdx) : raw;
    const rawNote = colonIdx >= 0 ? raw.slice(colonIdx + 1) : '';
    const id = readID(rawId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, note: cleanText(rawNote, 80) });
    if (items.length === 15) break;
  }
  return items;
}

export function parseSharedSearch(url: URL, defaults: SharedSearchState): SharedSearchState | null {
  const params = url.searchParams;
  if (params.get('cm_v') !== SHARED_VERSION) return null;

  const lat = readNumber(params.get('cm_lat'), 13.45, 14.12, false);
  const lng = readNumber(params.get('cm_lng'), 100.25, 100.98, false);
  const hasOffice = lat !== null && lng !== null;
  const latB = readNumber(params.get('cm_lat_b'), 13.45, 14.12, false);
  const lngB = readNumber(params.get('cm_lng_b'), 100.25, 100.98, false);
  const hasOfficeB = latB !== null && lngB !== null;
  const propertyType = params.get('cm_type');
  const verifiedOnly = params.get('cm_verified');
  const sortMode = params.get('cm_sort');
  const comparePicks = readPicks(params.getAll('cm_pick'));
  const sharedShortlist = readShortlist(params.getAll('cm_sl'));

  return {
    office: hasOffice ? { lat, lng } : defaults.office,
    activePresetId: hasOffice ? readID(params.get('cm_preset')) : defaults.activePresetId,
    placeLabel: hasOffice ? cleanText(params.get('cm_place'), 160) || null : defaults.placeLabel,
    stationId: hasOffice ? readID(params.get('cm_station')) : defaults.stationId,
    officeB: hasOfficeB ? { lat: latB, lng: lngB } : null,
    activePresetIdB: hasOfficeB ? readID(params.get('cm_preset_b')) : null,
    placeLabelB: hasOfficeB ? cleanText(params.get('cm_place_b'), 160) || null : null,
    stationIdB: hasOfficeB ? readID(params.get('cm_station_b')) : null,
    filters: {
      maxMinutes: readNumber(params.get('cm_minutes'), 15, 60) ?? defaults.filters.maxMinutes,
      maxRent: readNumber(params.get('cm_rent'), 0, 50_000) ?? defaults.filters.maxRent,
      maxTotalBudget: readNumber(params.get('cm_total'), 0, Number.MAX_SAFE_INTEGER) ?? defaults.filters.maxTotalBudget,
      maxCommuteBudget: readNumber(params.get('cm_commute'), 0, 4_000) ?? defaults.filters.maxCommuteBudget,
      propertyType: propertyType === 'condo' || propertyType === 'apartment' || propertyType === 'all'
        ? propertyType : defaults.filters.propertyType,
      verifiedOnly: verifiedOnly === '1' || (verifiedOnly !== '0' && defaults.filters.verifiedOnly),
      minWalkScore: readNumber(params.get('cm_walk_score'), 0, 100) ?? defaults.filters.minWalkScore,
      maxConvM: readNumber(params.get('cm_conv'), 0, 2000) ?? defaults.filters.maxConvM,
      maxMallM: readNumber(params.get('cm_mall'), 0, 5000) ?? defaults.filters.maxMallM,
      maxParkM: readNumber(params.get('cm_park'), 0, 5000) ?? defaults.filters.maxParkM,
      workdays: readNumber(params.get('cm_days'), 1, 31) ?? defaults.filters.workdays,
      walkMaxM: readNumber(params.get('cm_walk'), 400, 1200) ?? defaults.filters.walkMaxM,
    },
    sortMode:
      sortMode === 'time' ||
      sortMode === 'commute_cost' ||
      sortMode === 'true_cost' ||
      sortMode === 'walkability'
        ? sortMode
        : defaults.sortMode,
    originLines: readLines(params.get('cm_lines')),
    query: cleanText(params.get('cm_query'), SHARED_SEARCH_QUERY_LIMIT),
    comparePicks,
    compareOpen: comparePicks.length >= 2 && params.get('cm_compare') === '1',
    useSelectedRoutes: params.get('cm_routes') !== '0',
    sharedShortlist: sharedShortlist.length > 0 ? sharedShortlist : undefined,
  };
}

export function buildSharedSearchUrl(url: URL, state: SharedSearchState): URL {
  const shared = new URL(url);
  const params = shared.searchParams;
  for (const key of SHARED_PARAMS) params.delete(key);

  const { office, officeB, filters } = state;
  params.set('cm_v', SHARED_VERSION);
  params.set('cm_lat', office.lat.toFixed(5));
  params.set('cm_lng', office.lng.toFixed(5));
  if (officeB) {
    params.set('cm_lat_b', officeB.lat.toFixed(5));
    params.set('cm_lng_b', officeB.lng.toFixed(5));
  }
  params.set('cm_minutes', String(filters.maxMinutes));
  params.set('cm_rent', String(filters.maxRent));
  params.set('cm_total', String(filters.maxTotalBudget));
  params.set('cm_commute', String(filters.maxCommuteBudget));
  params.set('cm_type', filters.propertyType);
  params.set('cm_verified', filters.verifiedOnly ? '1' : '0');
  params.set('cm_days', String(filters.workdays));
  params.set('cm_walk', String(filters.walkMaxM));
  if (filters.minWalkScore > 0) params.set('cm_walk_score', String(filters.minWalkScore));
  if (filters.maxConvM > 0) params.set('cm_conv', String(filters.maxConvM));
  if (filters.maxMallM > 0) params.set('cm_mall', String(filters.maxMallM));
  if (filters.maxParkM > 0) params.set('cm_park', String(filters.maxParkM));
  params.set('cm_sort', state.sortMode);

  const optional = {
    cm_preset: readID(state.activePresetId),
    cm_place: cleanText(state.placeLabel, 160),
    cm_station: readID(state.stationId),
    cm_preset_b: officeB ? readID(state.activePresetIdB) : null,
    cm_place_b: officeB ? cleanText(state.placeLabelB, 160) : '',
    cm_station_b: officeB ? readID(state.stationIdB) : null,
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

  if (state.sharedShortlist && state.sharedShortlist.length > 0) {
    for (const item of state.sharedShortlist.slice(0, 15)) {
      const id = readID(item.id);
      if (!id) continue;
      const note = cleanText(item.note, 80);
      params.append('cm_sl', note ? `${id}:${note}` : id);
    }
  }

  return shared;
}
