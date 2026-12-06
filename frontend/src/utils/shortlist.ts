import type { ListingResult } from '../types/commute';
import { getListingRentRange } from './rentPricing';

export interface ShortlistEntry {
  id: string;
  title_th: string;
  title_en: string;
  property_type: 'condo' | 'apartment';
  district: string;
  lat: number;
  lng: number;
  station_id: string;
  station_name_th: string;
  line_code: string;
  rent_median_thb?: number;
  rent_source?: string;
  listing_url?: string;
  note: string;
  saved_at: string;
}

const SHORTLIST_STORAGE_KEY = 'bangkok-commute-map:shortlist:v1';
export const MAX_SHORTLIST_ITEMS = 30;
export const MAX_SHORTLIST_NOTE_CHARS = 120;

export function loadShortlist(): ShortlistEntry[] {
  try {
    const raw = window.localStorage.getItem(SHORTLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: ShortlistEntry[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      result.push({
        id,
        title_th: typeof item.title_th === 'string' ? item.title_th : id,
        title_en: typeof item.title_en === 'string' ? item.title_en : '',
        property_type: item.property_type === 'apartment' ? 'apartment' : 'condo',
        district: typeof item.district === 'string' ? item.district : '',
        lat: typeof item.lat === 'number' ? item.lat : 13.7367,
        lng: typeof item.lng === 'number' ? item.lng : 100.5603,
        station_id: typeof item.station_id === 'string' ? item.station_id : '',
        station_name_th: typeof item.station_name_th === 'string' ? item.station_name_th : '',
        line_code: typeof item.line_code === 'string' ? item.line_code : '',
        rent_median_thb:
          typeof item.rent_median_thb === 'number' && item.rent_median_thb > 0
            ? item.rent_median_thb
            : undefined,
        rent_source: typeof item.rent_source === 'string' ? item.rent_source : undefined,
        listing_url: typeof item.listing_url === 'string' ? item.listing_url : undefined,
        note: typeof item.note === 'string' ? item.note.slice(0, MAX_SHORTLIST_NOTE_CHARS) : '',
        saved_at: typeof item.saved_at === 'string' ? item.saved_at : new Date().toISOString(),
      });
      if (result.length >= MAX_SHORTLIST_ITEMS) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function saveShortlist(entries: ShortlistEntry[]): void {
  try {
    window.localStorage.setItem(
      SHORTLIST_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_SHORTLIST_ITEMS))
    );
  } catch {
    // Ignore storage quota / privacy mode errors cleanly
  }
}

export function listingToShortlistEntry(
  listing: ListingResult,
  existingNote = ''
): ShortlistEntry {
  const rent = getListingRentRange(listing);
  return {
    id: listing.id,
    title_th: listing.title_th,
    title_en: listing.title_en,
    property_type: listing.property_type,
    district: listing.district,
    lat: listing.lat,
    lng: listing.lng,
    station_id: listing.origin_station.id,
    station_name_th: listing.origin_station.name_th,
    line_code: listing.origin_station.line_code,
    rent_median_thb: rent?.median,
    rent_source: rent?.source,
    listing_url: listing.listing_url,
    note: existingNote.slice(0, MAX_SHORTLIST_NOTE_CHARS),
    saved_at: new Date().toISOString(),
  };
}
