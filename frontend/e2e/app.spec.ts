import { expect, test, type Page } from '@playwright/test';

// 1x1 transparent PNG for fast, deterministic offline map tile stubs in CI
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const MOCK_PRESETS = [
  {
    id: 'asok',
    name_th: 'อโศก',
    name_en: 'Asok',
    subtitle_th: 'แยกอโศก-สุขุมวิท',
    lat: 13.7367,
    lng: 100.5603,
    nearest_hint: 'BTS Asok / MRT Sukhumvit',
  },
  {
    id: 'silom',
    name_th: 'สีลม',
    name_en: 'Silom',
    subtitle_th: 'สีลมคอมเพล็กซ์',
    lat: 13.7285,
    lng: 100.5343,
    nearest_hint: 'BTS Sala Daeng / MRT Si Lom',
  },
  {
    id: 'rama9',
    name_th: 'พระราม 9',
    name_en: 'Rama 9',
    subtitle_th: 'G Tower / New CBD',
    lat: 13.7579,
    lng: 100.5653,
    nearest_hint: 'MRT Phra Ram 9',
  },
];

const MOCK_STATIONS = [
  {
    id: 'BTS_E4',
    name_th: 'อโศก',
    name_en: 'Asok',
    line_code: 'BTS_SUK',
    operator: 'BTS',
    is_extension: false,
    lat: 13.737,
    lng: 100.5603,
  },
  {
    id: 'BTS_E5',
    name_th: 'พร้อมพงษ์',
    name_en: 'Phrom Phong',
    line_code: 'BTS_SUK',
    operator: 'BTS',
    is_extension: false,
    lat: 13.7304,
    lng: 100.5698,
  },
  {
    id: 'BTS_E9',
    name_th: 'อ่อนนุช',
    name_en: 'On Nut',
    line_code: 'BTS_SUK',
    operator: 'BTS',
    is_extension: false,
    lat: 13.7056,
    lng: 100.601,
  },
  {
    id: 'MRT_BL22',
    name_th: 'สุขุมวิท',
    name_en: 'Sukhumvit',
    line_code: 'MRT_BL',
    operator: 'MRT',
    is_extension: false,
    lat: 13.7377,
    lng: 100.5612,
  },
  {
    id: 'MRT_BL20',
    name_th: 'พระราม 9',
    name_en: 'Phra Ram 9',
    line_code: 'MRT_BL',
    operator: 'MRT',
    is_extension: false,
    lat: 13.7579,
    lng: 100.5651,
  },
];

const MOCK_EDGES = [
  { from: 'BTS_E4', to: 'BTS_E5', line_code: 'BTS_SUK', travel_minutes: 2, is_transfer: false },
  { from: 'BTS_E5', to: 'BTS_E9', line_code: 'BTS_SUK', travel_minutes: 8, is_transfer: false },
  { from: 'MRT_BL22', to: 'MRT_BL20', line_code: 'MRT_BL', travel_minutes: 6, is_transfer: false },
  { from: 'BTS_E4', to: 'MRT_BL22', line_code: '', travel_minutes: 4, is_transfer: true },
];

function makeBaseListings(isDual: boolean) {
  const base = [
    {
      id: 'LST_E2E_1',
      title_th: 'แอชตัน อโศก',
      title_en: 'Ashton Asoke',
      property_type: 'condo',
      district: 'วัฒนา',
      monthly_rent_thb: 0,
      estimated_rent_thb: 24000,
      estimated_rent_min_thb: 22000,
      estimated_rent_max_thb: 28000,
      monthly_total_thb: isDual ? 26420 : 25100,
      price_source: 'PropertyHub',
      portal_sample_count: 24,
      portal_updated_at: '2026-12-03',
      price_status: 'unverified',
      price_tier: 'portal_building',
      listing_url: 'https://propertyhub.in.th/example-ashton',
      listing_url_label: 'PropertyHub',
      verified_report_count: 0,
      room_size_sqm: 34,
      bedrooms: 1,
      lat: 13.7376,
      lng: 100.5615,
      origin_station: MOCK_STATIONS[0],
      dest_station: MOCK_STATIONS[0],
      home_access: { distance_m: 140, mode: 'walk', minutes: 2, one_way_cost_thb: 0, distance_source: 'osrm_foot' },
      office_access: { distance_m: 120, mode: 'walk', minutes: 2, one_way_cost_thb: 0, distance_source: 'osrm_foot' },
      route: {
        origin_id: 'BTS_E4',
        dest_id: 'BTS_E5',
        station_ids: ['BTS_E4', 'BTS_E5'],
        rail_minutes: 6,
        transfer_count: 0,
        transfer_minutes: 0,
        total_rail_minutes: 6,
        fare_thb: 25,
        legs: [{ operator: 'BTS', from_station_id: 'BTS_E4', to_station_id: 'BTS_E5', hops: 1, has_extension: false, fare_thb: 25 }],
      },
      cost: {
        one_way_minutes: 14,
        one_way_fare_thb: 25,
        one_way_feeder_thb: 0,
        monthly_rail_thb: 1100,
        monthly_feeder_thb: 0,
        monthly_commute_thb: 1100,
        true_monthly_cost_thb: 1100,
        monthly_commute_hours: 10.3,
      },
      zone_color: 'green',
      amenities: {
        score: 94,
        conv_m: 80,
        conv_th: '7-Eleven',
        conv_lat: 13.738,
        conv_lng: 100.5612,
        conv_500m: 5,
        mall_m: 180,
        mall_th: 'Terminal 21',
        mall_lat: 13.7377,
        mall_lng: 100.5604,
        park_m: 620,
        park_th: 'สวนเบญจกิติ',
        park_en: 'Benjakitti Park',
        park_lat: 13.7318,
        park_lng: 100.5588,
        hosp_m: 1150,
        hosp_th: 'รพ.บำรุงราษฎร์',
        hosp_en: 'Bumrungrad Hospital',
        hosp_lat: 13.7463,
        hosp_lng: 100.5528,
      },
    },
    {
      id: 'LST_E2E_2',
      title_th: 'เดอะ เบส สุขุมวิท 77',
      title_en: 'The Base Sukhumvit 77',
      property_type: 'condo',
      district: 'วัฒนา',
      monthly_rent_thb: 0,
      estimated_rent_thb: 12000,
      estimated_rent_min_thb: 11000,
      estimated_rent_max_thb: 14000,
      monthly_total_thb: isDual ? 15080 : 13540,
      price_source: 'PropertyHub',
      portal_sample_count: 32,
      portal_updated_at: '2026-12-03',
      price_status: 'unverified',
      price_tier: 'portal_building',
      listing_url: 'https://propertyhub.in.th/example-thebase',
      listing_url_label: 'PropertyHub',
      verified_report_count: 0,
      room_size_sqm: 30,
      bedrooms: 1,
      lat: 13.7115,
      lng: 100.6025,
      origin_station: MOCK_STATIONS[2],
      dest_station: MOCK_STATIONS[0],
      home_access: { distance_m: 420, mode: 'walk', minutes: 6, one_way_cost_thb: 0, distance_source: 'osrm_foot' },
      office_access: { distance_m: 150, mode: 'walk', minutes: 2, one_way_cost_thb: 0, distance_source: 'osrm_foot' },
      route: {
        origin_id: 'BTS_E9',
        dest_id: 'BTS_E4',
        station_ids: ['BTS_E9', 'BTS_E5', 'BTS_E4'],
        rail_minutes: 10,
        transfer_count: 0,
        transfer_minutes: 0,
        total_rail_minutes: 10,
        fare_thb: 35,
        legs: [{ operator: 'BTS', from_station_id: 'BTS_E9', to_station_id: 'BTS_E4', hops: 5, has_extension: false, fare_thb: 35 }],
      },
      cost: {
        one_way_minutes: 22,
        one_way_fare_thb: 35,
        one_way_feeder_thb: 0,
        monthly_rail_thb: 1540,
        monthly_feeder_thb: 0,
        monthly_commute_thb: 1540,
        true_monthly_cost_thb: 1540,
        monthly_commute_hours: 16.1,
      },
      zone_color: 'yellow',
      amenities: {
        score: 82,
        conv_m: 120,
        conv_th: '7-Eleven',
        conv_500m: 4,
        super_m: 260,
        super_th: 'Big C On Nut',
        mall_m: 580,
        mall_th: 'Century On Nut',
      },
    },
  ];

  if (!isDual) return base;

  return base.map((item, idx) => ({
    ...item,
    commute_b: {
      origin_station: MOCK_STATIONS[3],
      dest_station: MOCK_STATIONS[4],
      home_access: item.home_access,
      office_access: item.office_access,
      route: {
        origin_id: 'MRT_BL22',
        dest_id: 'MRT_BL20',
        station_ids: ['MRT_BL22', 'MRT_BL20'],
        rail_minutes: 6,
        transfer_count: 0,
        transfer_minutes: 0,
        total_rail_minutes: 6,
        fare_thb: 30,
        legs: [{ operator: 'MRT', from_station_id: 'MRT_BL22', to_station_id: 'MRT_BL20', hops: 2, has_extension: false, fare_thb: 30 }],
      },
      cost: {
        one_way_minutes: idx === 0 ? 16 : 24,
        one_way_fare_thb: 30,
        one_way_feeder_thb: 0,
        monthly_rail_thb: 1320,
        monthly_feeder_thb: 0,
        monthly_commute_thb: 1320,
        true_monthly_cost_thb: 1320,
        monthly_commute_hours: 11.7,
      },
      zone_color: idx === 0 ? 'green' : 'yellow',
    },
    combined_monthly_commute_thb: idx === 0 ? 2420 : 2860,
    combined_monthly_total_thb: idx === 0 ? 26420 : 14860,
    avg_one_way_minutes: idx === 0 ? 15 : 23,
    max_one_way_minutes: idx === 0 ? 16 : 24,
    commute_time_diff_minutes: 2,
  }));
}

async function setupApiAndTileMocks(page: Page) {
  const tileHosts = new Set<string>();
  const searchUrls: string[] = [];
  const compareBodies: Record<string, unknown>[] = [];

  // Block & track external map tile requests cleanly (verifying zero CARTO usage!)
  await page.route(/^https:\/\/(tile\.openstreetmap\.org|server\.arcgisonline\.com|.*carto.*)\/.*/, async (route) => {
    const url = new URL(route.request().url());
    tileHosts.add(url.hostname);
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: TINY_PNG,
    });
  });

  await page.route('**/api/presets', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ presets: MOCK_PRESETS }),
    });
  });

  await page.route('**/api/transit/network', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ stations: MOCK_STATIONS, edges: MOCK_EDGES }),
    });
  });

  await page.route('**/api/commute/search**', async (route) => {
    const rawUrl = route.request().url();
    searchUrls.push(rawUrl);
    const url = new URL(rawUrl);
    const isDual = Boolean(url.searchParams.get('lat_b') && url.searchParams.get('lng_b'));
    const maxTotal = Number(url.searchParams.get('max_total_budget') || '0');
    const minWalk = Number(url.searchParams.get('min_walk_score') || '0');
    const maxPark = Number(url.searchParams.get('max_park_m') || '0');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    let listings = makeBaseListings(isDual);
    if (maxTotal > 0) {
      listings = listings.filter((item) => (item.monthly_total_thb ?? 0) <= maxTotal);
    }
    if (minWalk > 0) {
      listings = listings.filter((item) => (item.amenities?.score ?? 0) >= minWalk);
    }
    if (maxPark > 0) {
      listings = listings.filter(
        (item) => (item.amenities?.park_m ?? 0) > 0 && (item.amenities?.park_m ?? 0) <= maxPark
      );
    }
    if (q) {
      listings = listings.filter(
        (item) =>
          item.title_th.toLowerCase().includes(q) ||
          item.title_en.toLowerCase().includes(q) ||
          item.origin_station.name_th.toLowerCase().includes(q) ||
          item.origin_station.name_en.toLowerCase().includes(q)
      );
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'X-Cache': 'HIT', 'X-Query-Time-Ms': '2.40' },
      body: JSON.stringify({
        office: {
          lat: Number(url.searchParams.get('lat') || '13.7367'),
          lng: Number(url.searchParams.get('lng') || '100.5603'),
        },
        office_b: isDual
          ? {
              lat: Number(url.searchParams.get('lat_b')),
              lng: Number(url.searchParams.get('lng_b')),
            }
          : undefined,
        params: {
          max_minutes: Number(url.searchParams.get('max_minutes') || '35'),
          max_budget: 0,
          max_total_budget: maxTotal,
          max_commute_budget: 0,
          verified_only: false,
          workdays: 22,
          walk_max_m: 800,
          sort: url.searchParams.get('sort') || 'time',
          limit: 1200,
        },
        detour_factor: 1.4,
        total_listings_count: listings.length,
        returned_listings_count: listings.length,
        nearest_office_stations: [{ station: MOCK_STATIONS[0], distance_m: 120 }],
        nearest_office_b_stations: isDual ? [{ station: MOCK_STATIONS[4], distance_m: 160 }] : undefined,
        reachable_stations: [
          {
            station: MOCK_STATIONS[0],
            zone_color: 'green',
            commute_minutes: 10,
            commute_b_minutes: isDual ? 15 : undefined,
            one_way_fare_thb: 25,
            transfers: 0,
            route: listings[0]?.route ?? makeBaseListings(false)[0].route,
            office_access: { distance_m: 120, mode: 'walk', minutes: 2, one_way_cost_thb: 0 },
          },
          {
            station: MOCK_STATIONS[2],
            zone_color: 'yellow',
            commute_minutes: 22,
            commute_b_minutes: isDual ? 24 : undefined,
            one_way_fare_thb: 35,
            transfers: 0,
            route: listings[1]?.route ?? makeBaseListings(false)[1].route,
            office_access: { distance_m: 150, mode: 'walk', minutes: 2, one_way_cost_thb: 0 },
          },
        ],
        listings,
      }),
    });
  });

  await page.route('**/api/commute/compare', async (route) => {
    const reqBody = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    compareBodies.push(reqBody);
    const hasOfficeB = Boolean(reqBody.office_b);
    const items = makeBaseListings(hasOfficeB);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        office: { lat: 13.7367, lng: 100.5603 },
        office_b: hasOfficeB ? reqBody.office_b : undefined,
        workdays: 22,
        walk_max_m: 800,
        nearest_office_stations: [{ station: MOCK_STATIONS[0], distance_m: 120 }],
        nearest_office_b_stations: hasOfficeB ? [{ station: MOCK_STATIONS[4], distance_m: 160 }] : undefined,
        items,
        summary: {
          lowest_true_cost_id: 'LST_E2E_2',
          lowest_commute_cost_id: 'LST_E2E_1',
          fastest_commute_id: 'LST_E2E_1',
          max_monthly_savings_thb: 11560,
          max_monthly_commute_savings_thb: 440,
          max_monthly_hours_saved: 5.8,
        },
      }),
    });
  });

  return { tileHosts, searchUrls, compareBodies };
}

test.describe('Bangkok Commute Map E2E', () => {
  test('loads keyless OSM map, PWA manifest, walkability POI badges, and zero page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const { tileHosts } = await setupApiAndTileMocks(page);
    await page.goto('/');

    // Leaflet map & Office pin mount cleanly
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.office-pin-pulse')).toHaveText('งาน');

    // Listings & real OpenStreetMap Walkability/POI badges render
    await expect(page.getByText('แอชตัน อโศก')).toBeVisible();
    await expect(page.getByText('ทำเล 94')).toBeVisible();
    await expect(page.getByText('Terminal 21')).toBeVisible();

    // Verify keyless OSM tiles loaded and CARTO is NEVER requested
    await expect.poll(() => tileHosts.has('tile.openstreetmap.org')).toBe(true);
    for (const host of tileHosts) {
      expect(host).not.toContain('carto');
    }

    // Verify installable PWA manifest is served cleanly
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    expect(pageErrors).toEqual([]);
  });

  test('station search, transit line highlight & clickable TransitLineInfoCard', async ({ page }) => {
    await setupApiAndTileMocks(page);
    await page.goto('/');

    // Switch to 192-station browser & pick On Nut (E9) -> auto-highlights Light Green line
    await page.getByRole('button', { name: /เลือกสถานีรถไฟฟ้า/ }).click();
    const input = page.getByLabel('ค้นหาสถานีรถไฟฟ้าหรือสถานที่ตั้งออฟฟิศในกรุงเทพฯ');
    await input.fill('อ่อนนุช');
    await page.getByRole('button', { name: /อ่อนนุช/ }).first().click();
    await expect(page.getByText('1 สาย')).toBeVisible();

    // Click MRT Blue line pill -> highlights it & opens lazy-loaded TransitLineInfoCard
    await page.getByRole('button', { name: 'น้ำเงิน', exact: true }).click();
    await expect(page.getByText('MRT สายสีน้ำเงิน')).toBeVisible();
    await expect(page.getByRole('button', { name: 'เฉพาะที่พักสายนี้' })).toBeVisible();
  });

  test('30% Salary Budget Helper filters listings & TH/EN switcher translates UI', async ({ page }) => {
    const { searchUrls } = await setupApiAndTileMocks(page);
    await page.goto('/');

    await expect(page.getByText('แอชตัน อโศก')).toBeVisible();
    await expect(page.getByText('เดอะ เบส สุขุมวิท 77')).toBeVisible();

    // Open 30% Salary Budget Helper & click ฿50k -> auto-applies 15,000 THB/mo total cap
    await page.getByRole('button', { name: /คำนวณงบจากเงินเดือน/ }).click();
    await page.getByRole('button', { name: '฿50k', exact: true }).click();
    await expect(page.locator('#max-total-budget')).toHaveValue('15000');

    // Expensive condo (25,100) filtered out; affordable condo (13,540) remains
    await expect(page.getByText('เดอะ เบส สุขุมวิท 77')).toBeVisible();
    await expect(page.getByText('แอชตัน อโศก')).toHaveCount(0);
    expect(searchUrls.some((u) => u.includes('max_total_budget=15000'))).toBe(true);

    // Switch language TH -> EN -> verify English UI & English building title
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByText('Real rail commute & market rent finder')).toBeVisible();
    await expect(page.getByText('The Base Sukhumvit 77')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sweet-Spot', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Areas', exact: true })).toBeVisible();
  });

  test('Dual-Destination (2-person mode) renders A & B pins and combined commute', async ({ page }) => {
    const { searchUrls } = await setupApiAndTileMocks(page);
    await page.goto('/');

    await page.getByRole('button', { name: '2 คน', exact: true }).click();
    await expect(page.locator('.office-pin-pulse')).toHaveText('งาน A');
    await expect(page.locator('.office-b-pin-pulse')).toHaveText('งาน B');

    await expect.poll(() => searchUrls.some((u) => u.includes('lat_b=') && u.includes('lng_b='))).toBe(true);
    await expect(page.getByText('A 14น.')).toBeVisible();
    await expect(page.getByText('B 16น.')).toBeVisible();
  });

  test('Saved Shortlist with personal notes, Sweet-Spot Pareto Chart, and Compare Modal', async ({ page }) => {
    await setupApiAndTileMocks(page);
    await page.goto('/');

    // Save first building -> open Shortlist modal -> add personal note
    await page.getByRole('button', { name: 'Save Ashton Asoke' }).click();
    await page.getByRole('button', { name: /บันทึกไว้/ }).click();
    await expect(page.getByRole('heading', { name: 'ที่พักที่บันทึกไว้' })).toBeVisible();

    const noteInput = page.getByPlaceholder(/จดโน้ตส่วนตัว/);
    await noteInput.fill('นัดดูห้องวันเสาร์ 14:00');
    await page.getByRole('button', { name: 'ปิดรายการที่บันทึกไว้' }).click();
    await expect(page.getByText('นัดดูห้องวันเสาร์ 14:00')).toBeVisible();

    // Open lazy-loaded Sweet-Spot Pareto Chart modal
    await page.getByRole('button', { name: 'กราฟคุ้มค่า', exact: true }).click();
    await expect(page.getByText('กราฟจุดคุ้มค่า (Rent vs Commute Sweet-Spot)')).toBeVisible();
    await expect(page.getByText(/จุดคุ้มค่าเด่น/)).toBeVisible();
    await page.getByRole('button', { name: 'ปิดกราฟจุดคุ้มค่า' }).click();

    // Pick 2 listings & open lazy-loaded CompareModal
    const compareButtons = page.getByRole('button', { name: 'เทียบ', exact: true });
    await compareButtons.nth(0).click();
    await compareButtons.nth(0).click();
    await page.getByRole('button', { name: 'เปรียบเทียบเลย' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Clicking a listing card shows the floating SelectedListingMapCard on map, and Escape dismisses it
    await page.getByText('แอชตัน อโศก').first().click();
    await expect(page.getByRole('button', { name: 'ปิดพรีวิวที่พัก' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'ปิดพรีวิวที่พัก' })).toHaveCount(0);
  });

  test('Walkability POI filters, Neighborhood Ranking modal, and 2-Person EN CompareModal', async ({ page }) => {
    const { searchUrls, compareBodies } = await setupApiAndTileMocks(page);
    await page.goto('/');

    // 1) Walkability sort + POI 1-click filters send expected query params & filter results
    await page.getByRole('button', { name: 'ทำเลดีสุด', exact: true }).click();
    await expect.poll(() => searchUrls.some((u) => u.includes('sort=walkability'))).toBe(true);

    await page.getByRole('button', { name: 'ใกล้สวน ≤1 กม.' }).click();
    await expect.poll(() => searchUrls.some((u) => u.includes('max_park_m=1000'))).toBe(true);
    await expect(page.getByText('แอชตัน อโศก')).toBeVisible();
    await expect(page.getByText('เดอะ เบส สุขุมวิท 77')).toHaveCount(0);

    // Clear park filter via removable active-filter chip in the drawer -> both buildings return
    await page.getByRole('button', { name: 'ใกล้สวน ≤1 กม.' }).nth(1).click();
    await expect(page.getByText('เดอะ เบส สุขุมวิท 77')).toBeVisible();

    // 2) Open Neighborhood Ranking modal ("เทียบย่าน") -> verify stations & click On Nut to filter
    await page.getByRole('button', { name: 'เทียบย่าน', exact: true }).click();
    const areaDialog = page.getByRole('dialog');
    await expect(areaDialog.getByText('เทียบย่าน / สถานีไหนคุ้มสุด?')).toBeVisible();
    await expect(areaDialog.getByText('ย่านคุ้มค่าที่สุด (ค่ากลางต่ำสุด)')).toBeVisible();
    await areaDialog.getByRole('button', { name: /อ่อนนุช/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('ค้นหาชื่อที่พัก สถานี หรือย่าน')).toHaveValue('อ่อนนุช');
    await page.getByLabel('ล้างคำค้นหา').click();
    await expect(page.getByText('แอชตัน อโศก')).toBeVisible();

    // 3) Enable 2-Person mode, switch to EN, and open Dual-Mode CompareModal
    await page.getByRole('button', { name: '2 คน', exact: true }).click();
    await page.getByRole('button', { name: 'EN', exact: true }).click();

    const compareBtns = page.getByRole('button', { name: 'Compare', exact: true });
    await compareBtns.nth(0).click();
    await compareBtns.nth(0).click();
    await page.getByRole('button', { name: 'Compare now', exact: true }).click();

    const cmpDialog = page.getByRole('dialog');
    await expect(cmpDialog).toBeVisible();
    await expect(cmpDialog.getByText('2-Person Mode (Office A + B)')).toBeVisible();
    await expect(cmpDialog.getByText('Walkability Score').first()).toBeVisible();
    await expect(cmpDialog.getByText('Person A').first()).toBeVisible();
    await expect(cmpDialog.getByText('Person B').first()).toBeVisible();
    expect(compareBodies.some((b) => Boolean(b.office_b))).toBe(true);
  });

  test('Airbnb Price Pills, Pin Mode toggle, Walk Radius Ring & OSM POI pins, and Smart Clustering', async ({ page }) => {
    await setupApiAndTileMocks(page);
    await page.goto('/');

    // 1) Default "ป้ายราคา" mode renders Airbnb price pills for listings
    const pricePill1 = page.locator('.bkk-price-pill[data-listing-id="LST_E2E_1"]');
    const pricePill2 = page.locator('.bkk-price-pill[data-listing-id="LST_E2E_2"]');
    await expect(pricePill1).toBeVisible();
    await expect(pricePill1).toContainText('฿24k');
    await expect(pricePill2).toContainText('฿12k');

    // 2) Switch to "จุดเวลา" mode -> hides price pills; switch back -> restores them
    await page.getByRole('button', { name: 'จุดเวลา', exact: true }).click();
    await expect(page.locator('.bkk-price-pill')).toHaveCount(0);
    await page.getByRole('button', { name: 'ป้ายราคา', exact: true }).click();
    await expect(pricePill1).toBeVisible();

    // 3) Click Airbnb price pill (On Nut ฿12k) directly on map -> highlights dark navy & opens preview card
    await pricePill2.click();
    await expect(pricePill2).toHaveClass(/bkk-price-pill--selected/);
    await expect(page.getByRole('button', { name: 'ปิดพรีวิวที่พัก' })).toBeVisible();

    // Select Ashton Asoke -> pops selected ฿24k pill above office pin & renders 500m/800m walk rings + OSM POI pins
    await page.getByText('แอชตัน อโศก').first().click();
    await expect(pricePill1).toHaveClass(/bkk-price-pill--selected/);
    await expect(page.locator('[data-walk-ring="500"]')).toBeVisible();
    await expect(page.locator('[data-walk-ring="800"]')).toBeVisible();
    await expect(page.locator('.bkk-poi-pin[data-poi-kind="mall"]')).toContainText('Terminal 21');
    await expect(page.locator('.bkk-poi-pin[data-poi-kind="park"]')).toContainText('สวนเบญจกิติ');

    // Toggle Walk Ring & POIs off and back on inside SelectedListingMapCard
    await page.getByRole('button', { name: 'รัศมีเดิน & POI' }).click();
    await expect(page.locator('[data-walk-ring="500"]')).toHaveCount(0);
    await expect(page.locator('.bkk-poi-pin')).toHaveCount(0);
    await page.getByRole('button', { name: 'รัศมีเดิน & POI' }).click();
    await expect(page.locator('[data-walk-ring="500"]')).toBeVisible();

    // 4) Smart Clustering when >24 dense listings appear at city zoom (zoom 12, On Nut area)
    await page.route('**/api/commute/search**', async (route) => {
      const template = makeBaseListings(false)[1];
      const dense = Array.from({ length: 30 }, (_, i) => ({
        ...template,
        id: `LST_DENSE_${i}`,
        title_th: `คอนโดอ่อนนุช ${i + 1}`,
        title_en: `On Nut Condo ${i + 1}`,
        estimated_rent_thb: 12000 + (i % 5) * 1000,
        lat: 13.706 + (i % 6) * 0.0005,
        lng: 100.601 + Math.floor(i / 6) * 0.0005,
      }));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'X-Cache': 'HIT', 'X-Query-Time-Ms': '3.10' },
        body: JSON.stringify({
          office: { lat: 13.7367, lng: 100.5603 },
          params: {
            max_minutes: 35,
            max_budget: 0,
            max_commute_budget: 0,
            verified_only: false,
            workdays: 22,
            walk_max_m: 800,
            sort: 'time',
            limit: 1200,
          },
          detour_factor: 1.4,
          total_listings_count: dense.length,
          returned_listings_count: dense.length,
          nearest_office_stations: [{ station: MOCK_STATIONS[0], distance_m: 120 }],
          reachable_stations: [],
          listings: dense,
        }),
      });
    });

    await page.goto('/');
    const clusterPill = page.locator('.bkk-cluster-pill').first();
    await expect(clusterPill).toBeVisible();
    await expect(clusterPill.locator('.bkk-cluster-count')).toContainText('30');
    await expect(clusterPill.locator('.bkk-cluster-rent')).toContainText('~฿');

    // Clicking cluster zooms in (>=14) and expands into individual Airbnb price pills
    await clusterPill.click();
    await expect(page.locator('.bkk-cluster-pill')).toHaveCount(0);
    await expect(page.locator('.bkk-price-pill').first()).toBeVisible();
  });
});
