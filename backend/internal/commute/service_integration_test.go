package commute

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/tk/bangkok-commute-map/backend/internal/cache"
	"github.com/tk/bangkok-commute-map/backend/internal/config"
	"github.com/tk/bangkok-commute-map/backend/internal/db"
	"github.com/tk/bangkok-commute-map/backend/internal/transit"
)

func TestPriceReportValidationAndOutliers(t *testing.T) {
	now := time.Date(2026, 11, 25, 0, 0, 0, 0, time.UTC)

	valid := SubmitPriceReportRequest{
		MonthlyRentTHB: 85000, // Luxury serviced residence (e.g. Rajanakarn Apartment)
		RoomSizeSqm:    180,
		RoomType:       "2br",
		ReportedMonth:  "2026-11",
		Note:           "เช่าจากเว็บ RJ Residence",
		SourceURL:      "https://www.rjresidence.com/project/rajanakarn",
	}
	if err := ValidatePriceReportInput(valid, now); err != nil {
		t.Fatalf("expected valid luxury report with https URL, got %v", err)
	}

	badURL := valid
	badURL.SourceURL = "javascript:alert(1)"
	if err := ValidatePriceReportInput(badURL, now); err == nil {
		t.Errorf("expected error for non-http(s) source_url")
	}

	future := valid
	future.ReportedMonth = "2027-01"
	if err := ValidatePriceReportInput(future, now); err == nil {
		t.Errorf("expected error for future reported_month")
	}

	tooCheap := valid
	tooCheap.MonthlyRentTHB = 500
	if err := ValidatePriceReportInput(tooCheap, now); err == nil {
		t.Errorf("expected error for rent below 1500")
	}

	// Never flag outlier when fewer than 3 existing reports exist (allows real ฿85,000 luxury apartments!)
	if IsRentOutlierAgainstMedian(85000, VerifiedPriceStats{ReportCount: 0, MedianRentTHB: 0}) {
		t.Errorf("expected first report never flagged as outlier")
	}
	// Flag extreme outlier once >= 3 verified reports establish a consensus median
	consensus := VerifiedPriceStats{ReportCount: 4, MedianRentTHB: 15000}
	if IsRentOutlierAgainstMedian(16500, consensus) {
		t.Errorf("expected normal rent near consensus median not flagged")
	}
	if !IsRentOutlierAgainstMedian(2000, consensus) {
		t.Errorf("expected extreme low troll rent vs consensus median to be flagged")
	}
	if !IsRentOutlierAgainstMedian(95000, consensus) {
		t.Errorf("expected extreme high rent vs consensus median to be flagged")
	}
	if HashClientIP("1.2.3.4") != HashClientIP("1.2.3.4") || HashClientIP("1.2.3.4") == "1.2.3.4" {
		t.Errorf("expected deterministic non-raw IP hash")
	}
}

func TestBuildListingResult_SameStationAvoidsDoubleWinDetour(t *testing.T) {
	// Same-station zero-rail scenario: home & office both nearest BTS Saphan Khwai, 900m apart.
	st := transit.Station{ID: "BTS_N7", NameTH: "สะพานควาย", Operator: "BTS", Lat: 13.7938, Lng: 100.5497}
	rec := ListingRecord{
		ID:             "LST_TEST",
		TitleTH:        "รัจนาการ",
		Lat:            13.7905,
		Lng:            100.5430,
		StationID:      st.ID,
		WalkToStationM: 1368,
		DistanceSource: "osrm_foot",
	}
	stOpt := ReachableStation{
		Station:      st,
		Route:        transit.RouteResult{OriginID: st.ID, DestID: st.ID, StationIDs: []string{st.ID}},
		OfficeAccess: transit.AccessLeg{DistanceM: 1638, Mode: "win", Minutes: 6, OneWayCostTHB: 25},
	}
	office := OfficePoint{Lat: 13.7880, Lng: 100.5510} // ~900m straight line -> ~1,260m direct detour -> 1 win (฿20), NOT ฿20+฿25!

	res := buildListingResult(rec, stOpt, st, office, 22, 800, nil)
	if res.PriceStatus != "unverified" || res.MonthlyRentTHB != 0 || res.PriceTier != "none" {
		t.Fatalf("expected unverified 0 rent (no guessing), got status=%s tier=%s rent=%d", res.PriceStatus, res.PriceTier, res.MonthlyRentTHB)
	}
	if res.OfficeAccess.OneWayCostTHB != 0 {
		t.Fatalf("expected zero second-leg office feeder on same-station direct trip, got %+v", res.OfficeAccess)
	}
	if res.Cost.OneWayFeederTHB > 25 {
		t.Fatalf("expected single direct feeder <= 25 THB instead of double-win 45 THB, got %d", res.Cost.OneWayFeederTHB)
	}
}

func TestBuildListingResult_PriceTiers(t *testing.T) {
	st := transit.Station{ID: "MRT_BL18", NameTH: "ห้วยขวาง", Operator: "MRT", Lat: 13.7789, Lng: 100.5736}
	stOpt := ReachableStation{
		Station:      st,
		Route:        transit.RouteResult{OriginID: st.ID, DestID: "MRT_BL22", StationIDs: []string{st.ID, "MRT_BL22"}, TotalRailMinutes: 12, FareTHB: 28},
		OfficeAccess: transit.AccessLeg{DistanceM: 100, Mode: "walk", Minutes: 2, OneWayCostTHB: 0},
		StationPortalPrices: &StationPortalPrices{
			Condo:     &StationRentBenchmark{StationID: st.ID, PropertyType: "condo", P25MonthlyTHB: 12000, MedianMonthlyTHB: 15000, P75MonthlyTHB: 20000, SampleCount: 60, Source: "PropertyHub"},
			Apartment: &StationRentBenchmark{StationID: st.ID, PropertyType: "apartment", P25MonthlyTHB: 4000, MedianMonthlyTHB: 5500, P75MonthlyTHB: 7500, SampleCount: 40, Source: "RentHub"},
		},
	}
	office := OfficePoint{Lat: 13.7367, Lng: 100.5603}

	// 1. Baseline OSM zone estimate must NOT be exposed; apartment gets RentHub apartment station range (NOT condo!)
	zoneRec := ListingRecord{
		ID: "LST_APT", PropertyType: "apartment", Lat: 13.778, Lng: 100.574, StationID: st.ID, WalkToStationM: 400,
		MonthlyRentTHB: 9000, EstimatedRentMinTHB: 7500, EstimatedRentMaxTHB: 10500,
		PriceSource: "ประเมินจากสถิติค่าเช่าต่อ ตร.ม. ตามโซนรถไฟฟ้า (DDproperty / Hipflat / FazWaz 2026)",
	}
	zoneRes := buildListingResult(zoneRec, stOpt, st, office, 22, 800, nil)
	if zoneRes.PriceTier != "none" || zoneRes.EstimatedRentTHB != 0 || zoneRes.MonthlyRentTHB != 0 {
		t.Fatalf("expected baseline OSM guess to be hidden, got %+v", zoneRes)
	}
	if zoneRes.StationRentBenchmark == nil || zoneRes.StationRentBenchmark.Source != "RentHub" || zoneRes.StationRentBenchmark.MedianMonthlyTHB != 5500 {
		t.Fatalf("expected apartment to receive RentHub apartment benchmark, got %+v", zoneRes.StationRentBenchmark)
	}
	if zoneRes.MonthlyTotalTHB != 0 {
		t.Errorf("station-only benchmark produced a building total: %d", zoneRes.MonthlyTotalTHB)
	}

	// 2. Exact RentHub building match (e.g. Sirima Mansion ฿2,500–฿3,700)
	portalBP := &BuildingPortalPrice{
		MinRentTHB: 2500, MedianRentTHB: 3100, MaxRentTHB: 3700,
		SampleCount: 1, Source: "RentHub", SourceURL: "https://www.renthub.in.th/sirima", UpdatedAt: "2026-11-26",
	}
	portalRes := buildListingResult(zoneRec, stOpt, st, office, 22, 800, portalBP)
	if portalRes.PriceTier != "portal_building" || portalRes.EstimatedRentMinTHB != 2500 || portalRes.EstimatedRentMaxTHB != 3700 || portalRes.PriceSource != "RentHub" {
		t.Fatalf("expected portal_building RentHub 2500-3700, got %+v", portalRes)
	}
	if want := portalBP.MedianRentTHB + portalRes.Cost.MonthlyCommuteTHB; portalRes.MonthlyTotalTHB != want {
		t.Errorf("market total = %d, want rent median plus commute (%d)", portalRes.MonthlyTotalTHB, want)
	}

	// 3. Exact building-matched HAR market data tier
	harRec := zoneRec
	harRec.ID = "LST_HAR"
	harRec.PropertyType = "condo"
	harRec.MonthlyRentTHB = 14000
	harRec.EstimatedRentMinTHB = 13500
	harRec.EstimatedRentMaxTHB = 15000
	harRec.PriceSource = "ราคาอ้างอิงจาก HAR โครงการจริง (11 ประกาศ · 2026-11)"
	harRes := buildListingResult(harRec, stOpt, st, office, 22, 800, nil)
	if harRes.PriceTier != "market_har" || harRes.EstimatedRentTHB != 14000 || harRes.StationRentBenchmark.Source != "PropertyHub" {
		t.Fatalf("expected market_har + condo PropertyHub benchmark, got %+v", harRes)
	}

	// 4. Exact building-matched Kaggle CSV tier
	kaggleRec := harRec
	kaggleRec.ID = "LST_KAGGLE"
	kaggleRec.MonthlyRentTHB = 18000
	kaggleRec.EstimatedRentMinTHB = 16000
	kaggleRec.EstimatedRentMaxTHB = 20000
	kaggleRec.PriceSource = "ฐานข้อมูลตลาด (Kaggle CSV · 5 ประกาศ · 2026-11)"
	kaggleRes := buildListingResult(kaggleRec, stOpt, st, office, 22, 800, nil)
	if kaggleRes.PriceTier != "market_kaggle" || kaggleRes.EstimatedRentTHB != 18000 {
		t.Fatalf("expected market_kaggle tier with 18000 estimate, got %+v", kaggleRes)
	}

	// 5. Verified tenant report overrides everything
	verRec := harRec
	verRec.VerifiedReportCount = 2
	verRec.VerifiedRentMedianTHB = 14500
	verRes := buildListingResult(verRec, stOpt, st, office, 22, 800, portalBP)
	if verRes.PriceTier != "verified" || verRes.PriceStatus != "verified" || verRes.MonthlyRentTHB != 14500 {
		t.Fatalf("expected verified tier with 14500 verified rent, got %+v", verRes)
	}
	if want := verRec.VerifiedRentMedianTHB + verRes.Cost.MonthlyCommuteTHB; verRes.MonthlyTotalTHB != want {
		t.Errorf("verified total = %d, want verified rent plus commute (%d)", verRes.MonthlyTotalTHB, want)
	}
}

func TestSortListings_TotalCostAcrossRentSources(t *testing.T) {
	listings := []ListingResult{
		{ID: "unknown", PriceStatus: "unverified"},
		{ID: "verified", PriceStatus: "verified", MonthlyTotalTHB: 6500},
		{ID: "market", PriceStatus: "unverified", MonthlyTotalTHB: 4800},
	}

	sortListings(listings, "true_cost")

	for i, want := range []string{"market", "verified", "unknown"} {
		if listings[i].ID != want {
			t.Errorf("listing %d = %q, want %q", i, listings[i].ID, want)
		}
	}
}

func TestMatchesSearchFilters_InclusiveBudgetRequiresBuildingPrice(t *testing.T) {
	params := NormalizeParams(SearchParams{
		MaxRent: 4000, MaxTotalBudget: 8600, PropertyType: "apartment", OriginLines: []string{"MRT_PK"},
	})
	market := ListingResult{
		PropertyType: "apartment", EstimatedRentMinTHB: 4000, EstimatedRentTHB: 8000, MonthlyTotalTHB: 8600,
		OriginStation: transit.Station{LineCode: "MRT_PK_MTT"},
	}
	if !matchesSearchFilters(market, params) {
		t.Fatal("expected the branch listing to fit the exact market floor and total caps")
	}
	params.MaxTotalBudget--
	if matchesSearchFilters(market, params) {
		t.Error("a total exceeding the cap by one baht must be excluded")
	}

	params.MaxRent = 0
	unknown := ListingResult{
		PropertyType: market.PropertyType, OriginStation: market.OriginStation,
		StationRentBenchmark: &StationRentBenchmark{MedianMonthlyTHB: 3000},
	}
	if matchesSearchFilters(unknown, params) {
		t.Error("a station benchmark alone cannot qualify a listing for a total budget")
	}
}

func TestBuildCompareSummary_TieBreaking(t *testing.T) {
	// Exact tie scenario: all 3 listings cost 6,760 THB/mo, with 22m, 17m, 21m commute.
	tiedCost := []ListingResult{
		{
			ID: "SLOWEST",
			Cost: transit.CommuteCostSummary{
				TrueMonthlyCostTHB:  6760,
				OneWayMinutes:       22,
				MonthlyCommuteHours: 16.1,
			},
		},
		{
			ID: "FASTEST",
			Cost: transit.CommuteCostSummary{
				TrueMonthlyCostTHB:  6760,
				OneWayMinutes:       17,
				MonthlyCommuteHours: 12.5,
			},
		},
		{
			ID: "MIDDLE",
			Cost: transit.CommuteCostSummary{
				TrueMonthlyCostTHB:  6760,
				OneWayMinutes:       21,
				MonthlyCommuteHours: 15.4,
			},
		},
	}

	s := buildCompareSummary(tiedCost)
	if s.MaxMonthlySavingsTHB != 0 {
		t.Fatalf("expected 0 savings on tied cost, got %d", s.MaxMonthlySavingsTHB)
	}
	if s.LowestTrueCostID != "FASTEST" {
		t.Fatalf("expected LowestTrueCostID to tie-break to FASTEST, got %s", s.LowestTrueCostID)
	}
	if s.FastestCommuteID != "FASTEST" {
		t.Fatalf("expected FastestCommuteID=FASTEST, got %s", s.FastestCommuteID)
	}
	if s.MaxMonthlyHoursSaved != 3.6 {
		t.Fatalf("expected MaxMonthlyHoursSaved=3.6, got %.1f", s.MaxMonthlyHoursSaved)
	}

	// Equal-time tie scenario: fastest should tie-break to lower commute cost.
	tiedTime := []ListingResult{
		{
			ID: "EXPENSIVE_16M",
			Cost: transit.CommuteCostSummary{
				MonthlyCommuteTHB:   1760,
				TrueMonthlyCostTHB:  17968,
				OneWayMinutes:       16,
				MonthlyCommuteHours: 11.7,
			},
		},
		{
			ID: "CHEAPER_16M",
			Cost: transit.CommuteCostSummary{
				MonthlyCommuteTHB:   968,
				TrueMonthlyCostTHB:  14040,
				OneWayMinutes:       16,
				MonthlyCommuteHours: 11.7,
			},
		},
	}
	s2 := buildCompareSummary(tiedTime)
	if s2.FastestCommuteID != "CHEAPER_16M" {
		t.Fatalf("expected FastestCommuteID to tie-break to CHEAPER_16M, got %s", s2.FastestCommuteID)
	}
}

func TestIsBetterStationOption_PrefersWalkOverWinForSmallTimeGain(t *testing.T) {
	walkOption := ReachableStation{
		CommuteMins:   12,
		OneWayFareTHB: 22,
		OfficeAccess:  transit.AccessLeg{DistanceM: 85, Mode: "walk", Minutes: 1, OneWayCostTHB: 0},
		Route:         transit.RouteResult{DestID: "MRT_BL20"},
	}
	winOption := ReachableStation{
		CommuteMins:   11,
		OneWayFareTHB: 20,
		OfficeAccess:  transit.AccessLeg{DistanceM: 890, Mode: "win", Minutes: 3, OneWayCostTHB: 15},
		Route:         transit.RouteResult{DestID: "MRT_BL19"},
	}
	if !isBetterStationOption(walkOption, winOption) {
		t.Fatalf("expected walkable exit (12m, ฿22) to beat paid win exit (11m, ฿35)")
	}
	if isBetterStationOption(winOption, walkOption) {
		t.Fatalf("expected paid win exit saving only 1 min not to beat walkable exit")
	}

	// If win saves >= 4 minutes (e.g. avoids a cross-system transfer), win should still win.
	fastWinOption := winOption
	fastWinOption.CommuteMins = 8
	if !isBetterStationOption(fastWinOption, walkOption) {
		t.Fatalf("expected win exit saving 4+ min to win over much slower walk exit")
	}
}

func TestQuantizedCacheKey_NearbyPointsShareKey(t *testing.T) {
	p1 := NormalizeParams(SearchParams{Lat: 13.73671, Lng: 100.56031, MaxMinutes: 35, MaxBudget: 18000, Workdays: 22, WalkMaxM: 800})
	p2 := NormalizeParams(SearchParams{Lat: 13.73699, Lng: 100.56012, MaxMinutes: 35, MaxBudget: 18000, Workdays: 22, WalkMaxM: 800})

	k1 := QuantizedCacheKey(p1)
	k2 := QuantizedCacheKey(p2)
	if k1 != k2 {
		t.Errorf("expected nearby points within ~100m to share cache key, got %q vs %q", k1, k2)
	}
}

func TestQuantizedCacheKey_SeparatesSearchFilters(t *testing.T) {
	base := SearchParams{Lat: 13.7367, Lng: 100.5603}
	key := func(params SearchParams) string {
		return QuantizedCacheKey(NormalizeParams(params))
	}
	for label, params := range map[string]SearchParams{
		"rent cap":      {Lat: base.Lat, Lng: base.Lng, MaxRent: 9000},
		"total cap":     {Lat: base.Lat, Lng: base.Lng, MaxTotalBudget: 14000},
		"property type": {Lat: base.Lat, Lng: base.Lng, PropertyType: "apartment"},
		"origin line":   {Lat: base.Lat, Lng: base.Lng, OriginLines: []string{"MRT_PK"}},
	} {
		if key(params) == key(base) {
			t.Errorf("changing %s must change the cache key", label)
		}
	}
	canonical := base
	canonical.OriginLines = []string{"BTS_SUK", "MRT_PK"}
	alias := base
	alias.OriginLines = []string{"MRT_PK_MTT", "BTS_SUK", "BTS_SUK"}
	if key(canonical) != key(alias) {
		t.Error("equivalent origin line sets must share a cache key")
	}
}

func TestZoneColorForMinutes(t *testing.T) {
	cases := map[int]string{
		10: "green",
		20: "green",
		21: "yellow",
		35: "yellow",
		36: "orange",
		45: "orange",
		46: "red",
	}
	for mins, want := range cases {
		if got := zoneColorForMinutes(mins); got != want {
			t.Errorf("zoneColorForMinutes(%d) = %q, want %q", mins, got, want)
		}
	}
}

func TestPostGISIntegration_SearchAndCompare(t *testing.T) {
	cfg := config.Load()
	ctx := context.Background()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatalf("database required but unavailable: %v", err)
		}
		t.Skipf("skipping PostGIS integration test (DB unavailable: %v)", err)
	}
	defer pool.Close()

	repo := NewRepository(pool)
	graph, err := repo.LoadTransitGraph(ctx)
	if err != nil {
		t.Fatalf("LoadTransitGraph failed: %v", err)
	}
	if len(graph.AllStations()) < 70 {
		t.Skipf("database not seeded yet (found %d stations); run `make seed` first", len(graph.AllStations()))
	}

	// Verify KNN nearest stations around Asok intersection.
	nearest, err := repo.FindNearestStations(ctx, 13.7367, 100.5603, 3)
	if err != nil {
		t.Fatalf("FindNearestStations failed: %v", err)
	}
	if len(nearest) != 3 {
		t.Fatalf("expected 3 nearest stations, got %d", len(nearest))
	}
	if nearest[0].Station.ID != "BTS_E4" && nearest[0].Station.ID != "MRT_BL22" {
		t.Errorf("expected BTS_E4 or MRT_BL22 nearest to Asok, got %s (%.1fm)", nearest[0].Station.ID, nearest[0].DistanceM)
	}

	cacheClient := cache.New(cfg.RedisAddr, cfg.RedisPassword, cfg.RedisDB)
	defer func() { _ = cacheClient.Close() }()
	_, _ = cacheClient.DeleteByPrefix(ctx, "commute:search:")

	svc := NewService(repo, graph, cacheClient)

	params := SearchParams{
		Lat:        13.7367,
		Lng:        100.5603,
		MaxMinutes: 35,
		MaxBudget:  25000,
		Workdays:   22,
		WalkMaxM:   800,
	}

	// First call: cache MISS.
	resp, hit, err := svc.Search(ctx, params)
	if err != nil {
		t.Fatalf("Search failed: %v", err)
	}
	if hit {
		t.Errorf("expected cache MISS on first search")
	}
	if len(resp.ReachableStations) == 0 {
		t.Fatalf("expected reachable stations around Asok")
	}
	if len(resp.Listings) < 2 {
		t.Fatalf("expected at least 2 matching listings, got %d", len(resp.Listings))
	}

	// The default search ranks listings by one-way commute time.
	for i := 1; i < len(resp.Listings); i++ {
		if resp.Listings[i].Cost.OneWayMinutes < resp.Listings[i-1].Cost.OneWayMinutes {
			t.Errorf("listings not sorted by commute minutes at index %d: %d < %d",
				i, resp.Listings[i].Cost.OneWayMinutes, resp.Listings[i-1].Cost.OneWayMinutes)
		}
	}

	// Second call with slightly offset coordinates (~20m): should be a Redis cache HIT when Redis is up.
	if cacheClient.Ping(ctx) == nil {
		paramsNearby := params
		paramsNearby.Lat = 13.7368
		paramsNearby.Lng = 100.5604
		_, hit2, err := svc.Search(ctx, paramsNearby)
		if err != nil {
			t.Fatalf("second Search failed: %v", err)
		}
		if !hit2 {
			t.Errorf("expected cache HIT on quantized nearby coordinates")
		}
	}

	// Test Compare with first and last listing from search results.
	compareResp, err := svc.Compare(ctx, CompareRequest{
		Office:     OfficePoint{Lat: 13.7367, Lng: 100.5603},
		Workdays:   22,
		WalkMaxM:   800,
		ListingIDs: []string{resp.Listings[0].ID, resp.Listings[len(resp.Listings)-1].ID},
	})
	if err != nil {
		t.Fatalf("Compare failed: %v", err)
	}
	if len(compareResp.Items) != 2 {
		t.Fatalf("expected 2 compared items, got %d", len(compareResp.Items))
	}
	if compareResp.Summary.LowestTrueCostID == "" || compareResp.Summary.FastestCommuteID == "" {
		t.Errorf("expected non-empty compare summary IDs, got %+v", compareResp.Summary)
	}
}

func TestPostGISIntegration_SearchFiltersBeforeLimit(t *testing.T) {
	cfg := config.Load()
	ctx := context.Background()
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatalf("database required but unavailable: %v", err)
		}
		t.Skipf("skipping PostGIS integration test (DB unavailable: %v)", err)
	}
	defer pool.Close()

	repo := NewRepository(pool)
	graph, err := repo.LoadTransitGraph(ctx)
	if err != nil {
		t.Fatalf("LoadTransitGraph failed: %v", err)
	}
	if len(graph.AllStations()) < 70 {
		t.Skipf("database not seeded yet (found %d stations); run `make seed` first", len(graph.AllStations()))
	}
	svc := NewService(repo, graph, nil)
	search := func(params SearchParams) SearchResponse {
		t.Helper()
		resp, _, err := svc.Search(ctx, params)
		if err != nil {
			t.Fatalf("Search failed: %v", err)
		}
		return resp
	}

	params := SearchParams{Lat: 13.7367, Lng: 100.5603, MaxMinutes: 35, Limit: maxSearchLimit}
	unfiltered := search(params)
	if len(unfiltered.Listings) < 2 {
		t.Fatalf("expected several candidates around Asok, got %d", len(unfiltered.Listings))
	}
	first := unfiltered.Listings[0]
	index := slices.IndexFunc(unfiltered.Listings[1:], func(item ListingResult) bool {
		return item.PropertyType != first.PropertyType && item.OriginStation.LineCode != first.OriginStation.LineCode &&
			item.PriceTier == "portal_building" && item.EstimatedRentMinTHB > 0 && item.MonthlyTotalTHB > 0
	})
	if index < 0 {
		t.Fatal("expected a priced candidate on a different property type and line than the first result")
	}
	target := unfiltered.Listings[index+1]
	params.PropertyType = target.PropertyType
	targetLine := normalizeOriginLine(target.OriginStation.LineCode)
	params.OriginLines = []string{targetLine}
	params.MaxRent = target.EstimatedRentMinTHB
	params.MaxTotalBudget = target.MonthlyTotalTHB

	filtered := search(params)
	if !slices.ContainsFunc(filtered.Listings, func(item ListingResult) bool { return item.ID == target.ID }) {
		t.Fatalf("expected target %s to fit its exact rent and total caps", target.ID)
	}
	for _, item := range filtered.Listings {
		if item.PropertyType != target.PropertyType || normalizeOriginLine(item.OriginStation.LineCode) != targetLine {
			t.Errorf("listing %s did not match the requested type and line", item.ID)
		}
		if item.MonthlyTotalTHB <= 0 || item.MonthlyTotalTHB > params.MaxTotalBudget {
			t.Errorf("listing %s has total %d outside the cap %d", item.ID, item.MonthlyTotalTHB, params.MaxTotalBudget)
		}
	}

	params.Limit = 1
	limited := search(params)
	if len(limited.Listings) != 1 || limited.ReturnedListingsCount != 1 || limited.Listings[0].ID != filtered.Listings[0].ID {
		t.Fatalf("expected first matching listing after limiting results, got %+v", limited.Listings)
	}
	if limited.TotalListingsCount != filtered.TotalListingsCount || limited.TotalListingsCount >= unfiltered.TotalListingsCount {
		t.Errorf("expected filtered count %d at either limit, got %d (unfiltered %d)", filtered.TotalListingsCount, limited.TotalListingsCount, unfiltered.TotalListingsCount)
	}
}

func TestSearchTextNormalizationAndCacheKey(t *testing.T) {
	params := NormalizeParams(SearchParams{Query: "  PP\t HOUSE  คลองเตย \n"})
	if want := "pp house คลองเตย"; params.Query != want {
		t.Fatalf("normalized query = %q, want %q", params.Query, want)
	}
	longQuery := NormalizeParams(SearchParams{Query: strings.Repeat("ก", maxSearchQueryRunes+1)})
	if want := strings.Repeat("ก", maxSearchQueryRunes); longQuery.Query != want {
		t.Fatalf("expected truncation at a Unicode character boundary, got %q", longQuery.Query)
	}
	first := NormalizeParams(SearchParams{Query: "  MRT: สีน้ำเงิน "})
	same := NormalizeParams(SearchParams{Query: "mrt: สีน้ำเงิน"})
	if QuantizedCacheKey(first) != QuantizedCacheKey(same) || QuantizedCacheKey(first) == QuantizedCacheKey(params) {
		t.Fatal("cache key should group equivalent search terms and separate distinct terms")
	}
	listing := ListingResult{
		TitleTH: "พีพี เฮาส์", TitleEN: "PP\t HOUSE  คลองเตย", District: "คลองเตย",
		OriginStation: transit.Station{NameTH: "ศูนย์การประชุมแห่งชาติสิริกิติ์", NameEN: "Queen Sirikit National Convention Centre"},
	}
	for _, query := range []string{"พีพี เฮาส์", "pp HOUSE คลองเตย", "คลองเตย", "สิริกิติ์", "queen sirikit"} {
		if !matchesSearchFilters(listing, NormalizeParams(SearchParams{Query: query})) {
			t.Errorf("expected listing to match %q", query)
		}
	}
	if matchesSearchFilters(listing, NormalizeParams(SearchParams{Query: "ห้วยขวาง"})) {
		t.Error("listing matched an unrelated station")
	}
}

func TestPostGISIntegration_SearchTextAndPinnedCompare(t *testing.T) {
	cfg := config.Load()
	ctx := context.Background()
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		if os.Getenv("REQUIRE_DB_TESTS") == "1" {
			t.Fatalf("database required but unavailable: %v", err)
		}
		t.Skipf("skipping PostGIS integration test (DB unavailable: %v)", err)
	}
	defer pool.Close()
	repo := NewRepository(pool)
	graph, err := repo.LoadTransitGraph(ctx)
	if err != nil {
		t.Fatalf("LoadTransitGraph failed: %v", err)
	}
	if len(graph.AllStations()) < 70 {
		t.Skipf("database not seeded yet (found %d stations); run `make seed` first", len(graph.AllStations()))
	}
	svc := NewService(repo, graph, nil)
	search := func(params SearchParams) SearchResponse {
		t.Helper()
		resp, _, err := svc.Search(ctx, params)
		if err != nil {
			t.Fatalf("Search failed: %v", err)
		}
		return resp
	}

	params := SearchParams{Lat: 13.7367, Lng: 100.5603, MaxMinutes: 35, Workdays: 16, WalkMaxM: 800, Limit: maxSearchLimit}
	unfiltered := search(params)
	if len(unfiltered.Listings) < 2 {
		t.Fatalf("expected multiple seeded properties around Asok, got %d", len(unfiltered.Listings))
	}
	targetIndex := slices.IndexFunc(unfiltered.Listings[1:], func(item ListingResult) bool {
		return item.TitleEN != "" && !matchesSearchFilters(unfiltered.Listings[0], NormalizeParams(SearchParams{
			MaxMinutes: params.MaxMinutes, Query: item.TitleEN,
		}))
	})
	if targetIndex == -1 {
		t.Fatal("could not find a text term that excludes the original first search result")
	}
	textParams := params
	textParams.Query = unfiltered.Listings[targetIndex+1].TitleEN
	textMatches := search(textParams)
	textParams.Limit = 1
	limited := search(textParams)
	if len(textMatches.Listings) == 0 || len(limited.Listings) != 1 || limited.Listings[0].ID != textMatches.Listings[0].ID ||
		limited.TotalListingsCount != textMatches.TotalListingsCount || limited.TotalListingsCount >= unfiltered.TotalListingsCount {
		t.Fatalf("expected q to filter before truncation, got %d overall matches and %d after limiting response", textMatches.TotalListingsCount, limited.TotalListingsCount)
	}

	ppParams := params
	ppParams.Query = " PP  HOUSE "
	ppUnfiltered := search(ppParams)
	ppIndex := slices.IndexFunc(ppUnfiltered.Listings, func(item ListingResult) bool { return item.ID == "LST_1908" })
	if ppIndex == -1 || ppUnfiltered.Listings[ppIndex].OriginStation.ID != "BTS_E5" {
		t.Fatal("expected text-only PP House lookup to retain its fastest preferred origin at Phrom Phong")
	}
	ppParams.Query = "Queen Sirikit National Convention Centre"
	ppByStation := search(ppParams)
	ppIndex = slices.IndexFunc(ppByStation.Listings, func(item ListingResult) bool { return item.ID == "LST_1908" })
	if ppIndex == -1 {
		t.Fatal("expected PP House to match the alternate origin station through text search")
	}
	pp := ppByStation.Listings[ppIndex]
	if pp.OriginStation.ID != "MRT_BL23" || pp.DestStation.ID != "MRT_BL22" {
		t.Fatalf("unexpected PP House route from station-name search: %+v", pp.Route)
	}
	directIndex := slices.IndexFunc(unfiltered.Listings, func(item ListingResult) bool { return len(item.Route.StationIDs) == 1 })
	if directIndex == -1 {
		t.Fatal("expected a direct route near Asok in the seeded results")
	}
	direct := unfiltered.Listings[directIndex]
	wanted := []ListingResult{pp, direct}
	req := CompareRequest{Office: ppByStation.Office, Workdays: params.Workdays, WalkMaxM: params.WalkMaxM}
	for _, item := range wanted {
		req.ListingIDs = append(req.ListingIDs, item.ID)
		req.RouteSelections = append(req.RouteSelections, CompareRouteSelection{
			ListingID: item.ID, OriginStationID: item.OriginStation.ID, DestStationID: item.DestStation.ID,
		})
	}
	resp, err := svc.Compare(ctx, req)
	if err != nil || len(resp.Items) != len(wanted) {
		t.Fatalf("expected pinned comparison of %d items, got %d: %v", len(wanted), len(resp.Items), err)
	}
	for i, want := range wanted {
		got := resp.Items[i]
		if got.ID != want.ID || got.OriginStation.ID != want.OriginStation.ID || got.DestStation.ID != want.DestStation.ID ||
			!slices.Equal(got.Route.StationIDs, want.Route.StationIDs) || got.HomeAccess != want.HomeAccess ||
			got.OfficeAccess != want.OfficeAccess || got.Cost != want.Cost || got.MonthlyTotalTHB != want.MonthlyTotalTHB {
			t.Errorf("pinned itinerary for %s diverged from search: route %+v, cost %+v", want.ID, got.Route, got.Cost)
		}
	}

	req.RouteSelections[0].OriginStationID = "BTS_CEN"
	if _, err := svc.Compare(ctx, req); !errors.Is(err, ErrCompareRouteUnavailable) {
		t.Errorf("missing home access should produce a route-unavailable error, got %v", err)
	}
	req.RouteSelections = nil
	legacy, err := svc.Compare(ctx, req)
	if err != nil || len(legacy.Items) != 2 || legacy.Items[0].OriginStation.ID != "BTS_E5" {
		t.Errorf("legacy comparison should select the automatic PP House BTS route, got %+v (%v)", legacy.Items, err)
	}
}

func TestMergeDualListingResult_AndDualSortingAndFiltering(t *testing.T) {
	a := ListingResult{
		ID:               "LST_MID",
		TitleTH:          "กลางเมืองคอนโด",
		PropertyType:     "condo",
		EstimatedRentTHB: 15000,
		OriginStation:    transit.Station{ID: "BTS_E4", NameTH: "อโศก", LineCode: "BTS_SUK"},
		Cost:             transit.CommuteCostSummary{OneWayMinutes: 14, MonthlyCommuteTHB: 1200},
	}
	b := ListingResult{
		ID:               "LST_MID",
		TitleTH:          "กลางเมืองคอนโด",
		PropertyType:     "condo",
		EstimatedRentTHB: 15000,
		OriginStation:    transit.Station{ID: "MRT_BL22", NameTH: "สุขุมวิท", LineCode: "MRT_BL"},
		Cost:             transit.CommuteCostSummary{OneWayMinutes: 22, MonthlyCommuteTHB: 1500},
	}

	merged := mergeDualListingResult(a, b)
	if merged.CommuteB == nil {
		t.Fatal("expected CommuteB to be populated")
	}
	if merged.CombinedMonthlyCommuteTHB != 2700 {
		t.Errorf("combined commute = %d, want 2700", merged.CombinedMonthlyCommuteTHB)
	}
	if merged.CombinedMonthlyTotalTHB != 17700 || merged.MonthlyTotalTHB != 17700 {
		t.Errorf("combined total = %d (monthly=%d), want 17700", merged.CombinedMonthlyTotalTHB, merged.MonthlyTotalTHB)
	}
	if merged.MaxOneWayMinutes != 22 || merged.AvgOneWayMinutes != 18 || merged.CommuteTimeDiffMinutes != 8 {
		t.Errorf("unexpected dual times: max=%d avg=%d diff=%d", merged.MaxOneWayMinutes, merged.AvgOneWayMinutes, merged.CommuteTimeDiffMinutes)
	}
	if merged.ZoneColor != "yellow" {
		t.Errorf("zone color = %q, want yellow (based on max 22m)", merged.ZoneColor)
	}

	// OriginLines filter should match either Person A (BTS_SUK) or Person B (MRT_BL).
	pBlue := NormalizeParams(SearchParams{MaxMinutes: 25, OriginLines: []string{"MRT_BL"}, MaxTotalBudget: 18000})
	if !matchesSearchFilters(merged, pBlue) {
		t.Errorf("expected dual listing to match Person B's MRT_BL origin line and combined total cap")
	}
	pTooStrict := NormalizeParams(SearchParams{MaxMinutes: 20})
	if matchesSearchFilters(merged, pTooStrict) {
		t.Errorf("expected dual listing with Person B at 22m to be excluded by max_minutes=20")
	}

	// Sorting by "time" in dual mode prefers lower MaxOneWayMinutes (fairness for both commuters).
	unbalanced := mergeDualListingResult(
		ListingResult{ID: "LST_UNBAL", Cost: transit.CommuteCostSummary{OneWayMinutes: 5, MonthlyCommuteTHB: 600}},
		ListingResult{ID: "LST_UNBAL", Cost: transit.CommuteCostSummary{OneWayMinutes: 30, MonthlyCommuteTHB: 1400}},
	)
	list := []ListingResult{unbalanced, merged}
	sortListings(list, "time")
	if list[0].ID != "LST_MID" {
		t.Errorf("expected balanced midpoint LST_MID (max 22m) before unbalanced LST_UNBAL (max 30m), got %s", list[0].ID)
	}

	// Cache key must separate single-office and dual-office searches.
	singleKey := QuantizedCacheKey(SearchParams{Lat: 13.7367, Lng: 100.5603})
	dualKey := QuantizedCacheKey(SearchParams{Lat: 13.7367, Lng: 100.5603, HasOfficeB: true, LatB: 13.7285, LngB: 100.5343})
	if singleKey == dualKey {
		t.Errorf("expected distinct cache keys for single vs dual office search")
	}
}

func TestLoadBuildingAmenities(t *testing.T) {
	amenities := LoadBuildingAmenities()
	if len(amenities) < 2500 {
		t.Fatalf("expected embedded OSM amenities for >=2500 buildings, got %d", len(amenities))
	}
	withCoords := 0
	for id, am := range amenities {
		if am.Score < 0 || am.Score > 100 {
			t.Fatalf("building %s has out-of-range walkability score %d", id, am.Score)
		}
		if am.ConvLat > 13.0 && am.ConvLng > 100.0 {
			withCoords++
		}
	}
	if withCoords < 2000 {
		t.Fatalf("expected >=2000 buildings with exact OSM POI coordinates, got %d", withCoords)
	}
}

func TestWalkabilitySortAndPOIFiltersAndDualCompareSummary(t *testing.T) {
	highWalk := ListingResult{
		ID:        "LST_HIGH_WALK",
		Cost:      transit.CommuteCostSummary{OneWayMinutes: 24, MonthlyCommuteTHB: 1500, MonthlyCommuteHours: 17.6},
		Amenities: &BuildingAmenities{Score: 92, ConvM: 120, MallM: 450, ParkM: 600},
	}
	lowWalk := ListingResult{
		ID:        "LST_LOW_WALK",
		Cost:      transit.CommuteCostSummary{OneWayMinutes: 12, MonthlyCommuteTHB: 900, MonthlyCommuteHours: 8.8},
		Amenities: &BuildingAmenities{Score: 48, ConvM: 520, MallM: 1800, ParkM: 2200},
	}
	noAmenities := ListingResult{
		ID:   "LST_NO_AM",
		Cost: transit.CommuteCostSummary{OneWayMinutes: 10, MonthlyCommuteTHB: 800, MonthlyCommuteHours: 7.3},
	}

	// Sort by walkability puts highest OSM score first regardless of commute time.
	list := []ListingResult{noAmenities, lowWalk, highWalk}
	sortListings(list, "walkability")
	if list[0].ID != "LST_HIGH_WALK" || list[1].ID != "LST_LOW_WALK" || list[2].ID != "LST_NO_AM" {
		t.Fatalf("unexpected walkability sort order: %s, %s, %s", list[0].ID, list[1].ID, list[2].ID)
	}

	// POI filters exclude non-matching and missing amenities.
	p := NormalizeParams(SearchParams{
		MaxMinutes:   45,
		MinWalkScore: 70,
		MaxConvM:     300,
		MaxMallM:     1000,
		MaxParkM:     1000,
		Sort:         "walkability",
	})
	if p.Sort != "walkability" {
		t.Fatalf("expected walkability sort to be preserved, got %q", p.Sort)
	}
	if !matchesSearchFilters(highWalk, p) {
		t.Errorf("expected highWalk to pass walkability & POI filters")
	}
	if matchesSearchFilters(lowWalk, p) {
		t.Errorf("expected lowWalk to fail walkability & POI filters")
	}
	if matchesSearchFilters(noAmenities, p) {
		t.Errorf("expected listing without amenities to fail min_walk_score filter")
	}

	// Cache key must change when POI filters change.
	k1 := QuantizedCacheKey(NormalizeParams(SearchParams{Lat: 13.7367, Lng: 100.5603}))
	k2 := QuantizedCacheKey(NormalizeParams(SearchParams{Lat: 13.7367, Lng: 100.5603, MinWalkScore: 70, MaxConvM: 300}))
	if k1 == k2 {
		t.Errorf("expected distinct cache keys when walkability/POI filters differ")
	}

	// Dual-office compare summary must aggregate both Person A and Person B commute metrics.
	dualBalanced := mergeDualListingResult(
		ListingResult{ID: "DUAL_BAL", EstimatedRentTHB: 15000, Cost: transit.CommuteCostSummary{OneWayMinutes: 15, MonthlyCommuteTHB: 1100, MonthlyCommuteHours: 11.0}},
		ListingResult{ID: "DUAL_BAL", EstimatedRentTHB: 15000, Cost: transit.CommuteCostSummary{OneWayMinutes: 18, MonthlyCommuteTHB: 1300, MonthlyCommuteHours: 13.2}},
	)
	dualFar := mergeDualListingResult(
		ListingResult{ID: "DUAL_FAR", EstimatedRentTHB: 18000, Cost: transit.CommuteCostSummary{OneWayMinutes: 10, MonthlyCommuteTHB: 800, MonthlyCommuteHours: 7.3}},
		ListingResult{ID: "DUAL_FAR", EstimatedRentTHB: 18000, Cost: transit.CommuteCostSummary{OneWayMinutes: 35, MonthlyCommuteTHB: 2200, MonthlyCommuteHours: 25.7}},
	)
	summary := buildCompareSummary([]ListingResult{dualFar, dualBalanced})
	if summary.FastestCommuteID != "DUAL_BAL" {
		t.Errorf("expected DUAL_BAL (max 18m) to beat DUAL_FAR (max 35m), got %s", summary.FastestCommuteID)
	}
	if summary.LowestCommuteCostID != "DUAL_BAL" {
		t.Errorf("expected DUAL_BAL (2,400 THB) to have lowest combined commute cost, got %s", summary.LowestCommuteCostID)
	}
	if summary.MaxMonthlyCommuteSavingsTHB != 600 {
		t.Errorf("expected 600 THB combined commute savings (3000-2400), got %d", summary.MaxMonthlyCommuteSavingsTHB)
	}
	if summary.LowestTrueCostID != "DUAL_BAL" || summary.MaxMonthlySavingsTHB != 3600 {
		t.Errorf("expected DUAL_BAL lowest combined true cost with 3600 THB savings, got id=%s savings=%d", summary.LowestTrueCostID, summary.MaxMonthlySavingsTHB)
	}
	if summary.MaxMonthlyHoursSaved != 8.8 {
		t.Errorf("expected 8.8 combined monthly hours saved (33.0-24.2), got %.1f", summary.MaxMonthlyHoursSaved)
	}
}
