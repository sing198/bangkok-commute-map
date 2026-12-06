import type { ListingResult, Station, ZoneColor } from '../types/commute';
import { getListingRentRange } from './rentPricing';

export interface ListingCluster {
  id: string;
  lat: number;
  lng: number;
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  count: number;
  medianRent: number;
  minMinutes: number;
  medianMinutes: number;
  zoneColor: ZoneColor;
  topStation: Station;
  members: ListingResult[];
}

export interface ClusterResult {
  clusters: ListingCluster[];
  singles: ListingResult[];
}

export interface PricePillLayoutResult {
  pills: ListingResult[];
  overflowDots: ListingResult[];
}

export interface MapViewportBounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

export function effectiveCommuteMinutes(item: ListingResult): number {
  return item.commute_b
    ? Math.max(item.cost.one_way_minutes, item.commute_b.cost.one_way_minutes)
    : item.cost.one_way_minutes;
}

export function projectToPixels(
  lat: number,
  lng: number,
  zoom: number
): { x: number; y: number } {
  const worldSize = 256 * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * worldSize;
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { x, y };
}

export function formatCompactBaht(amount: number): string {
  if (amount <= 0) return '';
  if (amount >= 100000) {
    return `฿${Math.round(amount / 1000)}k`;
  }
  if (amount >= 1000) {
    const k = amount / 1000;
    const formatted =
      k >= 20 ? String(Math.round(k)) : k.toFixed(1).replace(/\.0$/, '');
    return `฿${formatted}k`;
  }
  return `฿${amount}`;
}

export function formatListingPricePill(
  item: ListingResult,
  lang: 'th' | 'en'
): { text: string; hasRent: boolean; rent: number } {
  const rentRange = getListingRentRange(item);
  if (rentRange && rentRange.median > 0) {
    return {
      text: formatCompactBaht(rentRange.median),
      hasRent: true,
      rent: rentRange.median,
    };
  }
  const mins = effectiveCommuteMinutes(item);
  return {
    text: lang === 'en' ? `${mins}m` : `${mins}น.`,
    hasRent: false,
    rent: 0,
  };
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function zoneColorForMins(mins: number): ZoneColor {
  if (mins <= 20) return 'green';
  if (mins <= 35) return 'yellow';
  if (mins <= 45) return 'orange';
  return 'red';
}

export function shouldClusterListings(
  listingCount: number,
  zoom: number
): boolean {
  return listingCount > 24 && zoom <= 13;
}

/**
 * Pixel-space spatial grid clustering tuned for Greater Bangkok transit maps.
 * Selected, saved, and compared listings always stay visible as individual pins.
 */
export function clusterListingsByGrid(
  listings: ListingResult[],
  zoom: number,
  pinnedIds: Set<string>
): ClusterResult {
  const cellPx = zoom <= 11 ? 74 : zoom === 12 ? 66 : 56;
  const buckets = new Map<string, ListingResult[]>();
  const singles: ListingResult[] = [];

  for (const item of listings) {
    if (pinnedIds.has(item.id)) {
      singles.push(item);
      continue;
    }
    const { x, y } = projectToPixels(item.lat, item.lng, zoom);
    const cx = Math.floor(x / cellPx);
    const cy = Math.floor(y / cellPx);
    const key = `${cx}:${cy}`;
    const arr = buckets.get(key);
    if (arr) {
      arr.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const rawBuckets: Array<{
    key: string;
    members: ListingResult[];
    cx: number;
    cy: number;
  }> = [];

  for (const [key, members] of buckets.entries()) {
    let sumX = 0;
    let sumY = 0;
    for (const m of members) {
      const pt = projectToPixels(m.lat, m.lng, zoom);
      sumX += pt.x;
      sumY += pt.y;
    }
    rawBuckets.push({
      key,
      members: [...members],
      cx: sumX / members.length,
      cy: sumY / members.length,
    });
  }

  // Merge neighboring buckets whose centroids fall within pill collision range across grid seams
  rawBuckets.sort((a, b) => b.members.length - a.members.length);
  const mergeDistSq = (cellPx * 0.92) * (cellPx * 0.92);
  const mergedBuckets: typeof rawBuckets = [];

  for (const bucket of rawBuckets) {
    let target: (typeof rawBuckets)[number] | null = null;
    for (const existing of mergedBuckets) {
      const dx = bucket.cx - existing.cx;
      const dy = bucket.cy - existing.cy;
      if (dx * dx + dy * dy <= mergeDistSq) {
        target = existing;
        break;
      }
    }
    if (target) {
      const total = target.members.length + bucket.members.length;
      target.cx = (target.cx * target.members.length + bucket.cx * bucket.members.length) / total;
      target.cy = (target.cy * target.members.length + bucket.cy * bucket.members.length) / total;
      target.members.push(...bucket.members);
    } else {
      mergedBuckets.push(bucket);
    }
  }

  const clusters: ListingCluster[] = [];

  for (const { key, members } of mergedBuckets) {
    if (members.length === 1) {
      singles.push(members[0]);
      continue;
    }

    let sumLat = 0;
    let sumLng = 0;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minMinutes = Infinity;
    const minsList: number[] = [];
    const rentsList: number[] = [];
    const stationFreq = new Map<string, { station: Station; count: number }>();

    for (const m of members) {
      sumLat += m.lat;
      sumLng += m.lng;
      if (m.lat < minLat) minLat = m.lat;
      if (m.lat > maxLat) maxLat = m.lat;
      if (m.lng < minLng) minLng = m.lng;
      if (m.lng > maxLng) maxLng = m.lng;

      const mins = effectiveCommuteMinutes(m);
      minsList.push(mins);
      if (mins < minMinutes) minMinutes = mins;

      const rent = getListingRentRange(m);
      if (rent && rent.median > 0) {
        rentsList.push(rent.median);
      }

      const sid = m.origin_station.id;
      const prev = stationFreq.get(sid);
      if (prev) prev.count += 1;
      else stationFreq.set(sid, { station: m.origin_station, count: 1 });
    }

    let topStation = members[0].origin_station;
    let topStationCount = 0;
    for (const entry of stationFreq.values()) {
      if (entry.count > topStationCount) {
        topStationCount = entry.count;
        topStation = entry.station;
      }
    }

    const medianMinutes = medianNumber(minsList);

    clusters.push({
      id: `cl_${zoom}_${key}`,
      lat: sumLat / members.length,
      lng: sumLng / members.length,
      bounds: { minLat, maxLat, minLng, maxLng },
      count: members.length,
      medianRent: medianNumber(rentsList),
      minMinutes: Number.isFinite(minMinutes) ? minMinutes : medianMinutes,
      medianMinutes,
      zoneColor: zoneColorForMins(medianMinutes),
      topStation,
      members,
    });
  }

  return { clusters, singles };
}

/**
 * Airbnb-style collision avoidance for floating price pills.
 * Keeps up to `maxPills` non-overlapping price badges in the viewport,
 * while demoting crowded neighbors to clickable Canvas dots so nothing disappears.
 */
export function selectVisiblePricePills(
  listings: ListingResult[],
  zoom: number,
  viewport: MapViewportBounds | null,
  selectedListingId: string | null,
  savedIds: Set<string>,
  compareIds: Set<string>,
  maxPills = 85
): PricePillLayoutResult {
  // Filter loosely to viewport (+30% padding) when viewport is known
  let candidates = listings;
  if (viewport) {
    const latPad = Math.max(0.008, (viewport.north - viewport.south) * 0.3);
    const lngPad = Math.max(0.008, (viewport.east - viewport.west) * 0.3);
    const minLat = viewport.south - latPad;
    const maxLat = viewport.north + latPad;
    const minLng = viewport.west - lngPad;
    const maxLng = viewport.east + lngPad;
    candidates = listings.filter(
      (item) =>
        item.id === selectedListingId ||
        savedIds.has(item.id) ||
        compareIds.has(item.id) ||
        (item.lat >= minLat &&
          item.lat <= maxLat &&
          item.lng >= minLng &&
          item.lng <= maxLng)
    );
  }

  const priorityOf = (item: ListingResult): number => {
    if (item.id === selectedListingId) return 1000;
    if (savedIds.has(item.id)) return 500;
    if (compareIds.has(item.id)) return 400;
    if (item.price_status === 'verified') return 300;
    if (getListingRentRange(item)) return 200;
    return 100;
  };

  const ordered = [...candidates].sort((a, b) => {
    const pa = priorityOf(a);
    const pb = priorityOf(b);
    if (pa !== pb) return pb - pa;
    return effectiveCommuteMinutes(a) - effectiveCommuteMinutes(b);
  });

  const halfW = 31; // 62px pill collision width
  const halfH = 14; // 28px pill collision height
  const placed: Array<{ x: number; y: number }> = [];
  const pills: ListingResult[] = [];
  const overflowDots: ListingResult[] = [];

  for (const item of ordered) {
    const isPinned =
      item.id === selectedListingId ||
      savedIds.has(item.id) ||
      compareIds.has(item.id);
    const pt = projectToPixels(item.lat, item.lng, zoom);

    if (isPinned) {
      pills.push(item);
      placed.push(pt);
      continue;
    }

    if (pills.length >= maxPills) {
      overflowDots.push(item);
      continue;
    }

    let collides = false;
    for (let i = 0; i < placed.length; i++) {
      if (
        Math.abs(pt.x - placed[i].x) < halfW * 2 &&
        Math.abs(pt.y - placed[i].y) < halfH * 2
      ) {
        collides = true;
        break;
      }
    }

    if (collides) {
      overflowDots.push(item);
    } else {
      pills.push(item);
      placed.push(pt);
    }
  }

  return { pills, overflowDots };
}
