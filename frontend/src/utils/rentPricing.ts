import type { ListingResult } from '../types/commute';

export interface ListingRentRange {
  min: number;
  median: number;
  max: number;
  source: string;
  updatedAt?: string;
}

const marketSourceLabels = { portal_building: 'ประกาศเช่า', market_har: 'HAR', market_kaggle: 'Kaggle' };

export function getListingRentRange(item: ListingResult): ListingRentRange | null {
  if (item.price_status === 'verified' && item.monthly_rent_thb > 0) {
    const rent = item.monthly_rent_thb;
    return {
      min: rent,
      median: rent,
      max: rent,
      source: 'ผู้เช่ายืนยัน',
      updatedAt: item.latest_report_month,
    };
  }

  const tier = item.price_tier;
  const median = item.estimated_rent_thb ?? 0;
  if (median <= 0 || (tier !== 'portal_building' && tier !== 'market_har' && tier !== 'market_kaggle')) {
    return null;
  }

  const min = item.estimated_rent_min_thb ?? 0;
  return {
    min: min > 0 ? Math.min(min, median) : median,
    median,
    max: Math.max(item.estimated_rent_max_thb ?? 0, median),
    source: item.price_source?.trim() || marketSourceLabels[tier],
    updatedAt: item.portal_updated_at,
  };
}

const rentMonthFormat = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  timeZone: 'UTC',
  month: 'short',
  year: 'numeric',
});
const rentDateFormat = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatRentSnapshotDate(value?: string): string | undefined {
  if (!value || !/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return undefined;
  const hasDay = value.length === 10;
  const date = new Date(`${hasDay ? value : `${value}-01`}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) return undefined;
  return (hasDay ? rentDateFormat : rentMonthFormat).format(date);
}
