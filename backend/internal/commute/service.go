package commute

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/tk/bangkok-commute-map/backend/internal/cache"
	"github.com/tk/bangkok-commute-map/backend/internal/transit"
)

const (
	searchCacheTTL      = 15 * time.Minute
	defaultSearchLimit  = 800
	maxSearchLimit      = 2500
	maxAccessQueryDistM = 2500
	maxSearchQueryRunes = 100
)

// SearchParams defines query filters for /api/commute/search.
type SearchParams struct {
	Lat              float64
	Lng              float64
	HasOfficeB       bool
	LatB             float64
	LngB             float64
	MaxMinutes       int
	MaxBudget        int      // Legacy cap on verified monthly rent
	MaxCommuteBudget int      // Optional cap on real monthly commute cost (rail + feeder)
	MaxRent          int      // Optional cap on verified rent or the low end of building market rent
	MaxTotalBudget   int      // Optional cap on known building rent plus monthly commute cost
	PropertyType     string   // Optional "condo" or "apartment"
	OriginLines      []string // Optional canonical origin-station line codes
	Query            string   // Optional property or origin station name or district
	VerifiedOnly     bool     // If true, return only listings with tenant-verified real rent
	MinWalkScore     int      // Optional minimum OSM walkability score (0-100)
	MaxConvM         int      // Optional max walking distance in meters to nearest convenience store (7-11, etc.)
	MaxMallM         int      // Optional max walking distance in meters to nearest mall
	MaxParkM         int      // Optional max walking distance in meters to nearest park
	Workdays         int
	WalkMaxM         int
	Sort             string // "time" (default), "commute_cost", "true_cost", or "walkability"
	Limit            int
}

// ReachableStation is a station reachable within max_minutes with its zone color tier.
type ReachableStation struct {
	Station             transit.Station      `json:"station"`
	ZoneColor           string               `json:"zone_color"` // "green" (<=20), "yellow" (21-35), "orange" (36-45), "red" (>45)
	CommuteMins         int                  `json:"commute_minutes"`
	CommuteBMins        int                  `json:"commute_b_minutes,omitempty"`
	OneWayFareTHB       int                  `json:"one_way_fare_thb"`
	Transfers           int                  `json:"transfers"`
	Route               transit.RouteResult  `json:"route"`
	OfficeAccess        transit.AccessLeg    `json:"office_access"`
	StationPortalPrices *StationPortalPrices `json:"station_portal_prices,omitempty"`
}

// CommuterLeg captures the second commuter's complete door-to-door transit route and cost in dual-office mode.
type CommuterLeg struct {
	OriginStation transit.Station            `json:"origin_station"`
	DestStation   transit.Station            `json:"dest_station"`
	HomeAccess    transit.AccessLeg          `json:"home_access"`
	OfficeAccess  transit.AccessLeg          `json:"office_access"`
	Route         transit.RouteResult        `json:"route"`
	Cost          transit.CommuteCostSummary `json:"cost"`
	ZoneColor     string                     `json:"zone_color"`
}

// ListingResult is a real Bangkok building enriched with factual OSRM street walking distance,
// real BTS/MRT/ARL/SRT rail time & fare, verified user-reported rent, real building prices
// synced from RentHub/PropertyHub, and type-matched station rental ranges.
type ListingResult struct {
	ID                    string                     `json:"id"`
	OSMID                 string                     `json:"osm_id,omitempty"`
	TitleTH               string                     `json:"title_th"`
	TitleEN               string                     `json:"title_en"`
	PropertyType          string                     `json:"property_type"`
	District              string                     `json:"district"`
	MonthlyRentTHB        int                        `json:"monthly_rent_thb"` // >0 ONLY when price_status == "verified"
	MonthlyTotalTHB       int                        `json:"monthly_total_thb,omitempty"`
	EstimatedRentTHB      int                        `json:"estimated_rent_thb,omitempty"`
	EstimatedRentMinTHB   int                        `json:"estimated_rent_min_thb,omitempty"`
	EstimatedRentMaxTHB   int                        `json:"estimated_rent_max_thb,omitempty"`
	PriceSource           string                     `json:"price_source,omitempty"`
	PortalSampleCount     int                        `json:"portal_sample_count,omitempty"`
	PortalUpdatedAt       string                     `json:"portal_updated_at,omitempty"`
	PriceStatus           string                     `json:"price_status"` // "verified" or "unverified"
	PriceTier             string                     `json:"price_tier"`   // "verified", "portal_building", "market_har", "market_kaggle", or "none"
	StationRentBenchmark  *StationRentBenchmark      `json:"station_rent_benchmark,omitempty"`
	DataSource            string                     `json:"data_source,omitempty"`
	ListingURL            string                     `json:"listing_url,omitempty"`
	ListingURLLabel       string                     `json:"listing_url_label,omitempty"`
	VerifiedRentMedianTHB int                        `json:"verified_rent_median_thb,omitempty"`
	VerifiedReportCount   int                        `json:"verified_report_count"`
	LatestReportMonth     string                     `json:"latest_report_month,omitempty"`
	LatestSourceURL       string                     `json:"latest_source_url,omitempty"`
	RoomSizeSqm           float64                    `json:"room_size_sqm"`
	Bedrooms              int                        `json:"bedrooms"`
	Lat                   float64                    `json:"lat"`
	Lng                   float64                    `json:"lng"`
	OriginStation         transit.Station            `json:"origin_station"`
	DestStation           transit.Station            `json:"dest_station"`
	HomeAccess            transit.AccessLeg          `json:"home_access"`
	OfficeAccess          transit.AccessLeg          `json:"office_access"`
	Route                     transit.RouteResult        `json:"route"`
	Cost                      transit.CommuteCostSummary `json:"cost"`
	ZoneColor                 string                     `json:"zone_color"`
	Amenities                 *BuildingAmenities         `json:"amenities,omitempty"`
	CommuteB                  *CommuterLeg               `json:"commute_b,omitempty"`
	CombinedMonthlyCommuteTHB int                        `json:"combined_monthly_commute_thb,omitempty"`
	CombinedMonthlyTotalTHB   int                        `json:"combined_monthly_total_thb,omitempty"`
	AvgOneWayMinutes          int                        `json:"avg_one_way_minutes,omitempty"`
	MaxOneWayMinutes          int                        `json:"max_one_way_minutes,omitempty"`
	CommuteTimeDiffMinutes    int                        `json:"commute_time_diff_minutes,omitempty"`
}

// SearchResponse is returned by GET /api/commute/search.
type SearchResponse struct {
	Office                OfficePoint        `json:"office"`
	OfficeB               *OfficePoint       `json:"office_b,omitempty"`
	Params                SearchMeta         `json:"params"`
	DetourFactor          float64            `json:"detour_factor"`
	TotalListingsCount    int                `json:"total_listings_count"`
	ReturnedListingsCount int                `json:"returned_listings_count"`
	NearestStations       []NearestStation   `json:"nearest_office_stations"`
	NearestStationsB      []NearestStation   `json:"nearest_office_b_stations,omitempty"`
	ReachableStations     []ReachableStation `json:"reachable_stations"`
	Listings              []ListingResult    `json:"listings"`
}

type OfficePoint struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type SearchMeta struct {
	MaxMinutes       int      `json:"max_minutes"`
	MaxBudget        int      `json:"max_budget"`
	MaxCommuteBudget int      `json:"max_commute_budget"`
	MaxRent          int      `json:"max_rent"`
	MaxTotalBudget   int      `json:"max_total_budget"`
	PropertyType     string   `json:"property_type"`
	OriginLines      []string `json:"origin_lines,omitempty"`
	Query            string   `json:"q,omitempty"`
	VerifiedOnly     bool     `json:"verified_only"`
	MinWalkScore     int      `json:"min_walk_score,omitempty"`
	MaxConvM         int      `json:"max_conv_m,omitempty"`
	MaxMallM         int      `json:"max_mall_m,omitempty"`
	MaxParkM         int      `json:"max_park_m,omitempty"`
	Workdays         int      `json:"workdays"`
	WalkMaxM         int      `json:"walk_max_m"`
	Sort             string   `json:"sort"`
	Limit            int      `json:"limit"`
}

// CompareRequest is the JSON payload for POST /api/commute/compare.
type CompareRequest struct {
	Office          OfficePoint             `json:"office" binding:"required"`
	OfficeB         *OfficePoint            `json:"office_b,omitempty"`
	Workdays        int                     `json:"workdays"`
	WalkMaxM        int                     `json:"walk_max_m"`
	ListingIDs      []string                `json:"listing_ids" binding:"required,min=2,max=3"`
	RouteSelections []CompareRouteSelection `json:"route_selections,omitempty"`
}

// CompareRouteSelection identifies the route previously returned for a listing by Search.
type CompareRouteSelection struct {
	ListingID       string `json:"listing_id"`
	OriginStationID string `json:"origin_station_id"`
	DestStationID   string `json:"dest_station_id"`
}

var (
	ErrInvalidCompareRouteSelection = errors.New("invalid compare route selection")
	ErrCompareRouteUnavailable      = errors.New("selected route is no longer available")
	compareIDPattern                = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`)
)

// CompareSummary highlights the best commute cost and fastest commute trade-offs.
type CompareSummary struct {
	LowestTrueCostID            string  `json:"lowest_true_cost_id"`
	LowestCommuteCostID         string  `json:"lowest_commute_cost_id"`
	FastestCommuteID            string  `json:"fastest_commute_id"`
	MaxMonthlySavingsTHB        int     `json:"max_monthly_savings_thb"`
	MaxMonthlyCommuteSavingsTHB int     `json:"max_monthly_commute_savings_thb"`
	MaxMonthlyHoursSaved        float64 `json:"max_monthly_hours_saved"`
}

// CompareResponse is returned by POST /api/commute/compare.
type CompareResponse struct {
	Office           OfficePoint      `json:"office"`
	OfficeB          *OfficePoint     `json:"office_b,omitempty"`
	Workdays         int              `json:"workdays"`
	WalkMaxM         int              `json:"walk_max_m"`
	NearestStations  []NearestStation `json:"nearest_office_stations"`
	NearestStationsB []NearestStation `json:"nearest_office_b_stations,omitempty"`
	Items            []ListingResult  `json:"items"`
	Summary          CompareSummary   `json:"summary"`
}

// Service orchestrates PostGIS spatial queries, OSRM precomputed walking access,
// in-memory Dijkstra routing, crowdsourced price reports, real Thai portal prices
// (RentHub + PropertyHub), and Redis caching.
type Service struct {
	repo         *Repository
	graph        *transit.Graph
	cache        *cache.Client
	portalPrices PortalPriceStore
	amenities    map[string]BuildingAmenities
}

// NewService creates a Commute Service.
func NewService(repo *Repository, graph *transit.Graph, cacheClient *cache.Client) *Service {
	return &Service{
		repo:         repo,
		graph:        graph,
		cache:        cacheClient,
		portalPrices: LoadPortalPrices(),
		amenities:    LoadBuildingAmenities(),
	}
}

// TransitNetwork returns the full in-memory Bangkok rail stations and track segments for UI search and map line overlays.
func (s *Service) TransitNetwork() ([]transit.Station, []transit.NetworkEdge) {
	if s == nil || s.graph == nil {
		return nil, nil
	}
	return s.graph.NetworkSnapshot()
}

// NormalizeParams applies defaults and bounds to search parameters.
func NormalizeParams(p SearchParams) SearchParams {
	if p.MaxMinutes <= 0 {
		p.MaxMinutes = 45
	}
	if p.MaxMinutes > 120 {
		p.MaxMinutes = 120
	}
	if p.Workdays <= 0 {
		p.Workdays = 22
	}
	if p.Workdays > 31 {
		p.Workdays = 31
	}
	if p.WalkMaxM <= 0 {
		p.WalkMaxM = 800
	}
	if p.WalkMaxM > 2500 {
		p.WalkMaxM = 2500
	}
	switch p.Sort {
	case "time", "commute_cost", "true_cost", "walkability":
	default:
		p.Sort = "time"
	}
	if p.Limit <= 0 {
		p.Limit = defaultSearchLimit
	}
	if p.Limit > maxSearchLimit {
		p.Limit = maxSearchLimit
	}
	p.MaxRent = max(0, p.MaxRent)
	p.MaxTotalBudget = max(0, p.MaxTotalBudget)
	p.MinWalkScore = min(100, max(0, p.MinWalkScore))
	p.MaxConvM = max(0, p.MaxConvM)
	p.MaxMallM = max(0, p.MaxMallM)
	p.MaxParkM = max(0, p.MaxParkM)
	p.PropertyType = strings.ToLower(strings.TrimSpace(p.PropertyType))
	if p.PropertyType != "condo" && p.PropertyType != "apartment" {
		p.PropertyType = ""
	}
	var originLines []string
	for _, line := range p.OriginLines {
		if line = normalizeOriginLine(line); line != "" {
			originLines = append(originLines, line)
		}
	}
	slices.Sort(originLines)
	p.OriginLines = slices.Compact(originLines)
	query := []rune(normalizeSearchText(p.Query))
	p.Query = strings.TrimSpace(string(query[:min(len(query), maxSearchQueryRunes)]))
	return p
}

func normalizeSearchText(value string) string {
	return strings.ToLower(strings.Join(strings.Fields(value), " "))
}

func normalizeOriginLine(line string) string {
	line = strings.ToUpper(strings.TrimSpace(line))
	switch line {
	case "MRT_PK_MTT":
		return "MRT_PK"
	case "BTS_SUK", "BTS_SIL", "BTS_GOLD", "SRT_DR", "SRT_LR", "MRT_BL", "MRT_PP", "MRT_YL", "MRT_PK", "ARL":
		return line
	default:
		return ""
	}
}

// QuantizedCacheKey rounds coordinates to ~100m precision (3 decimal places)
// so nearby office clicks share cache entries and maximize Redis hit rate.
func QuantizedCacheKey(p SearchParams) string {
	qLat := math.Round(p.Lat*1000) / 1000
	qLng := math.Round(p.Lng*1000) / 1000
	officeBPart := "single"
	if p.HasOfficeB {
		qLatB := math.Round(p.LatB*1000) / 1000
		qLngB := math.Round(p.LngB*1000) / 1000
		officeBPart = fmt.Sprintf("%.3f:%.3f", qLatB, qLngB)
	}
	return fmt.Sprintf("commute:search:v16:%.3f:%.3f:%s:%d:%d:%d:%d:%d:%s:%s:%t:%d:%d:%d:%d:%d:%d:%s:%d:%s",
		qLat, qLng, officeBPart, p.MaxMinutes, p.MaxBudget, p.MaxCommuteBudget, p.MaxRent, p.MaxTotalBudget,
		p.PropertyType, strings.Join(p.OriginLines, ","), p.VerifiedOnly,
		p.MinWalkScore, p.MaxConvM, p.MaxMallM, p.MaxParkM,
		p.Workdays, p.WalkMaxM, p.Sort, p.Limit,
		base64.RawURLEncoding.EncodeToString([]byte(p.Query)))
}

func haversineMeters(lat1, lng1, lat2, lng2 float64) float64 {
	const earthRadiusM = 6371000.0
	p1 := lat1 * math.Pi / 180.0
	p2 := lat2 * math.Pi / 180.0
	dp := (lat2 - lat1) * math.Pi / 180.0
	dl := (lng2 - lng1) * math.Pi / 180.0
	a := math.Sin(dp/2)*math.Sin(dp/2) + math.Cos(p1)*math.Cos(p2)*math.Sin(dl/2)*math.Sin(dl/2)
	return 2 * earthRadiusM * math.Asin(math.Sqrt(a))
}

func buildListingResult(
	rec ListingRecord,
	stOpt ReachableStation,
	destSt transit.Station,
	office OfficePoint,
	workdays, walkMaxM int,
	buildingPortal *BuildingPortalPrice,
) ListingResult {
	distSrc := rec.DistanceSource
	if distSrc == "" {
		distSrc = "osrm_foot"
	}

	homeAccess := transit.CalculateAccessWithSource(rec.WalkToStationM, walkMaxM, distSrc)
	officeAccess := stOpt.OfficeAccess
	route := stOpt.Route

	// Fix same-station zero-rail V-detour: when home and office share the exact same station
	// (no rail segment boarded), calculate a single direct door-to-door trip instead of two
	// separate feeder legs to/from an unused station.
	if len(route.StationIDs) <= 1 {
		directStreetM := haversineMeters(rec.Lat, rec.Lng, office.Lat, office.Lng) * transit.BangkokDetourFactor
		homeAccess = transit.CalculateAccessWithSource(directStreetM, walkMaxM, "estimated_detour")
		officeAccess = transit.AccessLeg{
			DistanceM:      0,
			Mode:           "walk",
			Minutes:        0,
			OneWayCostTHB:  0,
			DistanceSource: "estimated_detour",
		}
	}

	// Never expose inaccurate baseline OSM zone guesses to the UI.
	// Priority:
	//   1) verified: tenant-submitted price reports
	//   2) portal_building: exact building price synced from RentHub / PropertyHub
	//   3) market_har / market_kaggle: exact building match from HAR or Kaggle CSV
	//   4) station_rent_benchmark: strictly matched by property_type (condo=PropertyHub, apartment=RentHub)
	verifiedRent := 0
	marketRent := 0
	marketRentMin := 0
	marketRentMax := 0
	priceSource := ""
	portalSamples := 0
	portalUpdated := ""
	priceStatus := "unverified"
	priceTier := "none"
	listingURL := rec.ListingURL
	listingURLLabel := rec.ListingURLLabel

	if rec.VerifiedReportCount > 0 && rec.VerifiedRentMedianTHB > 0 {
		verifiedRent = rec.VerifiedRentMedianTHB
		priceStatus = "verified"
		priceTier = "verified"
	} else if buildingPortal != nil && buildingPortal.MedianRentTHB > 0 {
		marketRent = buildingPortal.MedianRentTHB
		marketRentMin = buildingPortal.MinRentTHB
		marketRentMax = buildingPortal.MaxRentTHB
		priceSource = buildingPortal.Source
		portalSamples = buildingPortal.SampleCount
		portalUpdated = buildingPortal.UpdatedAt
		priceTier = "portal_building"
		if listingURL == "" && buildingPortal.SourceURL != "" {
			listingURL = buildingPortal.SourceURL
			listingURLLabel = buildingPortal.Source
		}
	} else if rec.MonthlyRentTHB > 0 && strings.HasPrefix(rec.PriceSource, "ราคาอ้างอิงจาก HAR") {
		marketRent = rec.MonthlyRentTHB
		marketRentMin = rec.EstimatedRentMinTHB
		marketRentMax = rec.EstimatedRentMaxTHB
		priceSource = rec.PriceSource
		priceTier = "market_har"
	} else if rec.MonthlyRentTHB > 0 && strings.HasPrefix(rec.PriceSource, "ฐานข้อมูลตลาด (Kaggle") {
		marketRent = rec.MonthlyRentTHB
		marketRentMin = rec.EstimatedRentMinTHB
		marketRentMax = rec.EstimatedRentMaxTHB
		priceSource = rec.PriceSource
		priceTier = "market_kaggle"
	}

	// Pick type-matched station range: condos ONLY use PropertyHub condo range,
	// apartments ONLY use RentHub apartment range (never mix condos and dorms!).
	var stBench *StationRentBenchmark
	if stOpt.StationPortalPrices != nil {
		if rec.PropertyType == "condo" {
			stBench = stOpt.StationPortalPrices.Condo
		} else {
			stBench = stOpt.StationPortalPrices.Apartment
		}
	}

	cost := transit.CalculateMonthlyCost(verifiedRent, homeAccess, officeAccess, route, workdays)
	monthlyTotal := 0
	if rent := max(verifiedRent, marketRent); rent > 0 {
		monthlyTotal = rent + cost.MonthlyCommuteTHB
	}

	return ListingResult{
		ID:                    rec.ID,
		OSMID:                 rec.OSMID,
		TitleTH:               rec.TitleTH,
		TitleEN:               rec.TitleEN,
		PropertyType:          rec.PropertyType,
		District:              rec.District,
		MonthlyRentTHB:        verifiedRent,
		MonthlyTotalTHB:       monthlyTotal,
		EstimatedRentTHB:      marketRent,
		EstimatedRentMinTHB:   marketRentMin,
		EstimatedRentMaxTHB:   marketRentMax,
		PriceSource:           priceSource,
		PortalSampleCount:     portalSamples,
		PortalUpdatedAt:       portalUpdated,
		PriceStatus:           priceStatus,
		PriceTier:             priceTier,
		StationRentBenchmark:  stBench,
		DataSource:            rec.DataSource,
		ListingURL:            listingURL,
		ListingURLLabel:       listingURLLabel,
		VerifiedRentMedianTHB: rec.VerifiedRentMedianTHB,
		VerifiedReportCount:   rec.VerifiedReportCount,
		LatestReportMonth:     rec.LatestReportMonth,
		LatestSourceURL:       rec.LatestSourceURL,
		RoomSizeSqm:           rec.RoomSizeSqm,
		Bedrooms:              rec.Bedrooms,
		Lat:                   rec.Lat,
		Lng:                   rec.Lng,
		OriginStation:         stOpt.Station,
		DestStation:           destSt,
		HomeAccess:            homeAccess,
		OfficeAccess:          officeAccess,
		Route:                 route,
		Cost:                  cost,
		ZoneColor:             zoneColorForMinutes(cost.OneWayMinutes),
	}
}

func mergeDualListingResult(a, b ListingResult) ListingResult {
	legB := &CommuterLeg{
		OriginStation: b.OriginStation,
		DestStation:   b.DestStation,
		HomeAccess:    b.HomeAccess,
		OfficeAccess:  b.OfficeAccess,
		Route:         b.Route,
		Cost:          b.Cost,
		ZoneColor:     b.ZoneColor,
	}
	combinedCommute := a.Cost.MonthlyCommuteTHB + b.Cost.MonthlyCommuteTHB
	rent := max(a.MonthlyRentTHB, a.EstimatedRentTHB)
	combinedTotal := 0
	if rent > 0 {
		combinedTotal = rent + combinedCommute
	}
	maxMins := max(a.Cost.OneWayMinutes, b.Cost.OneWayMinutes)
	avgMins := int(math.Round(float64(a.Cost.OneWayMinutes+b.Cost.OneWayMinutes) / 2.0))
	diffMins := a.Cost.OneWayMinutes - b.Cost.OneWayMinutes
	if diffMins < 0 {
		diffMins = -diffMins
	}

	a.CommuteB = legB
	a.CombinedMonthlyCommuteTHB = combinedCommute
	a.CombinedMonthlyTotalTHB = combinedTotal
	a.MonthlyTotalTHB = combinedTotal
	a.AvgOneWayMinutes = avgMins
	a.MaxOneWayMinutes = maxMins
	a.CommuteTimeDiffMinutes = diffMins
	a.ZoneColor = zoneColorForMinutes(maxMins)
	return a
}

// Search finds reachable stations and matching real Bangkok buildings ranked by factual commute metrics.
func (s *Service) Search(ctx context.Context, raw SearchParams) (SearchResponse, bool, error) {
	p := NormalizeParams(raw)
	cacheKey := QuantizedCacheKey(p)

	if cached, ok := s.cache.Get(ctx, cacheKey); ok {
		var resp SearchResponse
		if err := json.Unmarshal([]byte(cached), &resp); err == nil {
			return resp, true, nil
		}
	}

	nearest, err := s.repo.FindNearestStations(ctx, p.Lat, p.Lng, 4)
	if err != nil {
		return SearchResponse{}, false, err
	}
	if len(nearest) == 0 {
		return SearchResponse{}, false, fmt.Errorf("no transit stations found in database")
	}

	bestStationOption := s.computeBestStationOptions(nearest, p.MaxMinutes, p.WalkMaxM)

	var (
		officeBPtr         *OfficePoint
		nearestB           []NearestStation
		bestStationOptionB map[string]ReachableStation
	)
	if p.HasOfficeB {
		ptB := OfficePoint{Lat: p.LatB, Lng: p.LngB}
		officeBPtr = &ptB
		nearestB, err = s.repo.FindNearestStations(ctx, p.LatB, p.LngB, 4)
		if err != nil {
			return SearchResponse{}, false, err
		}
		bestStationOptionB = s.computeBestStationOptions(nearestB, p.MaxMinutes, p.WalkMaxM)
	}

	reachableStations := make([]ReachableStation, 0, len(bestStationOption))
	queryStationIDSet := make(map[string]struct{}, len(bestStationOption)+len(bestStationOptionB))
	if p.HasOfficeB {
		for id, optA := range bestStationOption {
			queryStationIDSet[id] = struct{}{}
			if optB, okB := bestStationOptionB[id]; okB {
				shared := optA
				shared.CommuteBMins = optB.CommuteMins
				shared.ZoneColor = zoneColorForMinutes(max(optA.CommuteMins, optB.CommuteMins))
				reachableStations = append(reachableStations, shared)
			}
		}
		for id := range bestStationOptionB {
			queryStationIDSet[id] = struct{}{}
		}
		sort.Slice(reachableStations, func(i, j int) bool {
			maxI := max(reachableStations[i].CommuteMins, reachableStations[i].CommuteBMins)
			maxJ := max(reachableStations[j].CommuteMins, reachableStations[j].CommuteBMins)
			if maxI != maxJ {
				return maxI < maxJ
			}
			avgI := reachableStations[i].CommuteMins + reachableStations[i].CommuteBMins
			avgJ := reachableStations[j].CommuteMins + reachableStations[j].CommuteBMins
			if avgI != avgJ {
				return avgI < avgJ
			}
			return reachableStations[i].Station.ID < reachableStations[j].Station.ID
		})
	} else {
		for id, opt := range bestStationOption {
			reachableStations = append(reachableStations, opt)
			queryStationIDSet[id] = struct{}{}
		}
		sort.Slice(reachableStations, func(i, j int) bool {
			if reachableStations[i].CommuteMins != reachableStations[j].CommuteMins {
				return reachableStations[i].CommuteMins < reachableStations[j].CommuteMins
			}
			return reachableStations[i].Station.ID < reachableStations[j].Station.ID
		})
	}

	queryStationIDs := make([]string, 0, len(queryStationIDSet))
	for id := range queryStationIDSet {
		queryStationIDs = append(queryStationIDs, id)
	}

	searchWalkM := p.WalkMaxM + 900
	if searchWalkM < 1800 {
		searchWalkM = 1800
	}
	if searchWalkM > maxAccessQueryDistM {
		searchWalkM = maxAccessQueryDistM
	}
	rawListings, err := s.repo.FindListingsNearStations(ctx, queryStationIDs, searchWalkM, p.MaxBudget)
	if err != nil {
		return SearchResponse{}, false, err
	}

	officePt := OfficePoint{Lat: p.Lat, Lng: p.Lng}
	listings := make([]ListingResult, 0, len(rawListings))

	if p.HasOfficeB {
		bestAByListing := make(map[string]ListingResult, len(rawListings))
		bestBByListing := make(map[string]ListingResult, len(rawListings))
		for _, rec := range rawListings {
			var bpPtr *BuildingPortalPrice
			if bp, okBP := s.portalPrices.Buildings[rec.ID]; okBP {
				bpCopy := bp
				bpPtr = &bpCopy
			}
			if stOptA, okA := bestStationOption[rec.StationID]; okA {
				destStA, _ := s.graph.Station(stOptA.Route.DestID)
				candA := buildListingResult(rec, stOptA, destStA, officePt, p.Workdays, p.WalkMaxM, bpPtr)
				if candA.Cost.OneWayMinutes <= p.MaxMinutes {
					if existing, exists := bestAByListing[rec.ID]; !exists || isBetterCommuteOption(candA, existing) {
						bestAByListing[rec.ID] = candA
					}
				}
			}
			if stOptB, okB := bestStationOptionB[rec.StationID]; okB {
				destStB, _ := s.graph.Station(stOptB.Route.DestID)
				candB := buildListingResult(rec, stOptB, destStB, *officeBPtr, p.Workdays, p.WalkMaxM, bpPtr)
				if candB.Cost.OneWayMinutes <= p.MaxMinutes {
					if existing, exists := bestBByListing[rec.ID]; !exists || isBetterCommuteOption(candB, existing) {
						bestBByListing[rec.ID] = candB
					}
				}
			}
		}
		for id, candA := range bestAByListing {
			candB, okB := bestBByListing[id]
			if !okB {
				continue
			}
			merged := mergeDualListingResult(candA, candB)
			if am, okAM := s.amenities[id]; okAM {
				amCopy := am
				merged.Amenities = &amCopy
			}
			if !matchesSearchFilters(merged, p) {
				continue
			}
			listings = append(listings, merged)
		}
	} else {
		bestByListing := make(map[string]ListingResult, len(rawListings))
		for _, rec := range rawListings {
			stOpt, ok := bestStationOption[rec.StationID]
			if !ok {
				continue
			}
			destSt, _ := s.graph.Station(stOpt.Route.DestID)
			var bpPtr *BuildingPortalPrice
			if bp, okBP := s.portalPrices.Buildings[rec.ID]; okBP {
				bpCopy := bp
				bpPtr = &bpCopy
			}
			candidate := buildListingResult(rec, stOpt, destSt, officePt, p.Workdays, p.WalkMaxM, bpPtr)
			if am, okAM := s.amenities[rec.ID]; okAM {
				amCopy := am
				candidate.Amenities = &amCopy
			}
			if !matchesSearchFilters(candidate, p) {
				continue
			}
			if existing, exists := bestByListing[rec.ID]; !exists || isBetterCommuteOption(candidate, existing) {
				bestByListing[rec.ID] = candidate
			}
		}
		for _, item := range bestByListing {
			listings = append(listings, item)
		}
	}
	sortListings(listings, p.Sort)

	totalCount := len(listings)
	if len(listings) > p.Limit {
		listings = listings[:p.Limit]
	}

	resp := SearchResponse{
		Office:  officePt,
		OfficeB: officeBPtr,
		Params: SearchMeta{
			MaxMinutes:       p.MaxMinutes,
			MaxBudget:        p.MaxBudget,
			MaxCommuteBudget: p.MaxCommuteBudget,
			MaxRent:          p.MaxRent,
			MaxTotalBudget:   p.MaxTotalBudget,
			PropertyType:     p.PropertyType,
			OriginLines:      p.OriginLines,
			Query:            p.Query,
			VerifiedOnly:     p.VerifiedOnly,
			MinWalkScore:     p.MinWalkScore,
			MaxConvM:         p.MaxConvM,
			MaxMallM:         p.MaxMallM,
			MaxParkM:         p.MaxParkM,
			Workdays:         p.Workdays,
			WalkMaxM:         p.WalkMaxM,
			Sort:             p.Sort,
			Limit:            p.Limit,
		},
		DetourFactor:          transit.BangkokDetourFactor,
		TotalListingsCount:    totalCount,
		ReturnedListingsCount: len(listings),
		NearestStations:       nearest,
		NearestStationsB:      nearestB,
		ReachableStations:     reachableStations,
		Listings:              listings,
	}

	if encoded, err := json.Marshal(resp); err == nil {
		s.cache.Set(ctx, cacheKey, string(encoded), searchCacheTTL)
	}

	return resp, false, nil
}

func matchesSearchFilters(candidate ListingResult, p SearchParams) bool {
	effectiveMins := candidate.Cost.OneWayMinutes
	effectiveCommuteCost := candidate.Cost.MonthlyCommuteTHB
	if candidate.CommuteB != nil {
		effectiveMins = max(candidate.Cost.OneWayMinutes, candidate.CommuteB.Cost.OneWayMinutes)
		effectiveCommuteCost = candidate.CombinedMonthlyCommuteTHB
	}
	if effectiveMins > p.MaxMinutes ||
		p.MaxCommuteBudget > 0 && effectiveCommuteCost > p.MaxCommuteBudget ||
		p.VerifiedOnly && candidate.PriceStatus != "verified" ||
		p.PropertyType != "" && candidate.PropertyType != p.PropertyType {
		return false
	}
	if len(p.OriginLines) > 0 {
		matchedLine := slices.Contains(p.OriginLines, normalizeOriginLine(candidate.OriginStation.LineCode))
		if !matchedLine && candidate.CommuteB != nil {
			matchedLine = slices.Contains(p.OriginLines, normalizeOriginLine(candidate.CommuteB.OriginStation.LineCode))
		}
		if !matchedLine {
			return false
		}
	}
	if p.MaxTotalBudget > 0 && (candidate.MonthlyTotalTHB <= 0 || candidate.MonthlyTotalTHB > p.MaxTotalBudget) {
		return false
	}
	if p.MaxRent > 0 {
		rent := candidate.MonthlyRentTHB
		if rent == 0 && candidate.EstimatedRentTHB > 0 {
			rent = candidate.EstimatedRentMinTHB
			if rent <= 0 {
				rent = candidate.EstimatedRentTHB
			}
		}
		if rent <= 0 || rent > p.MaxRent {
			return false
		}
	}
	if p.MinWalkScore > 0 {
		if candidate.Amenities == nil || candidate.Amenities.Score < p.MinWalkScore {
			return false
		}
	}
	if p.MaxConvM > 0 {
		if candidate.Amenities == nil || candidate.Amenities.ConvM <= 0 || candidate.Amenities.ConvM > p.MaxConvM {
			return false
		}
	}
	if p.MaxMallM > 0 {
		if candidate.Amenities == nil || candidate.Amenities.MallM <= 0 || candidate.Amenities.MallM > p.MaxMallM {
			return false
		}
	}
	if p.MaxParkM > 0 {
		if candidate.Amenities == nil || candidate.Amenities.ParkM <= 0 || candidate.Amenities.ParkM > p.MaxParkM {
			return false
		}
	}
	if p.Query == "" {
		return true
	}
	if strings.Contains(normalizeSearchText(candidate.TitleTH), p.Query) ||
		strings.Contains(normalizeSearchText(candidate.TitleEN), p.Query) ||
		strings.Contains(normalizeSearchText(candidate.District), p.Query) ||
		strings.Contains(normalizeSearchText(candidate.OriginStation.NameTH), p.Query) ||
		strings.Contains(normalizeSearchText(candidate.OriginStation.NameEN), p.Query) {
		return true
	}
	if candidate.CommuteB != nil {
		return strings.Contains(normalizeSearchText(candidate.CommuteB.OriginStation.NameTH), p.Query) ||
			strings.Contains(normalizeSearchText(candidate.CommuteB.OriginStation.NameEN), p.Query)
	}
	return false
}

// Compare evaluates 2-3 specific listings side-by-side against a target office location.
func (s *Service) Compare(ctx context.Context, req CompareRequest) (CompareResponse, error) {
	selections, err := indexCompareRouteSelections(req)
	if err != nil {
		return CompareResponse{}, err
	}
	workdays := req.Workdays
	if workdays <= 0 {
		workdays = 22
	}
	walkMaxM := req.WalkMaxM
	if walkMaxM <= 0 {
		walkMaxM = 800
	}
	if len(selections) > 0 {
		workdays = min(workdays, 31)
		walkMaxM = min(walkMaxM, 2500)
	}

	nearest, err := s.repo.FindNearestStations(ctx, req.Office.Lat, req.Office.Lng, 4)
	if err != nil {
		return CompareResponse{}, err
	}
	if len(nearest) == 0 {
		return CompareResponse{}, fmt.Errorf("no transit stations found in database")
	}

	searchWalkM := walkMaxM + 900
	if searchWalkM < 1800 {
		searchWalkM = 1800
	}
	if searchWalkM > maxAccessQueryDistM {
		searchWalkM = maxAccessQueryDistM
	}
	records, err := s.repo.FindListingsByIDsNearStations(ctx, req.ListingIDs, searchWalkM)
	if err != nil {
		return CompareResponse{}, err
	}
	if len(records) == 0 && len(selections) == 0 {
		return CompareResponse{}, fmt.Errorf("no matching listings found")
	}

	var (
		nearestB           []NearestStation
		bestStationOptionB map[string]ReachableStation
	)
	if req.OfficeB != nil {
		nearestB, err = s.repo.FindNearestStations(ctx, req.OfficeB.Lat, req.OfficeB.Lng, 4)
		if err != nil {
			return CompareResponse{}, err
		}
		if len(nearestB) == 0 {
			return CompareResponse{}, fmt.Errorf("no transit stations found for office B")
		}
		bestStationOptionB = s.computeBestStationOptions(nearestB, -1, walkMaxM)
	}

	var bestStationOption map[string]ReachableStation
	if len(selections) < len(req.ListingIDs) {
		bestStationOption = s.computeBestStationOptions(nearest, -1, walkMaxM)
	}
	pinnedOptions := make(map[string]map[string]ReachableStation)
	for _, ns := range nearest {
		if slices.ContainsFunc(req.RouteSelections, func(sel CompareRouteSelection) bool {
			return sel.DestStationID == ns.Station.ID
		}) {
			pinnedOptions[ns.Station.ID] = s.stationOptionsToDestination(ns, -1, walkMaxM)
		}
	}

	bestByListing := make(map[string]ListingResult, len(req.ListingIDs))
	bestBByListing := make(map[string]ListingResult, len(req.ListingIDs))
	for _, rec := range records {
		var bpPtr *BuildingPortalPrice
		if bp, okBP := s.portalPrices.Buildings[rec.ID]; okBP {
			bpCopy := bp
			bpPtr = &bpCopy
		}

		// Compute Person B's best station option independently of Person A's pinned route.
		if req.OfficeB != nil {
			if stOptB, okB := bestStationOptionB[rec.StationID]; okB {
				destStB, _ := s.graph.Station(stOptB.Route.DestID)
				candB := buildListingResult(rec, stOptB, destStB, *req.OfficeB, workdays, walkMaxM, bpPtr)
				if existingB, existsB := bestBByListing[rec.ID]; !existsB || isBetterCommuteOption(candB, existingB) {
					bestBByListing[rec.ID] = candB
				}
			}
		}

		selection, pinned := selections[rec.ID]
		options := bestStationOption
		if pinned {
			if rec.StationID != selection.OriginStationID {
				continue
			}
			options = pinnedOptions[selection.DestStationID]
		}
		stOpt, ok := options[rec.StationID]
		if !ok {
			continue
		}
		destSt, _ := s.graph.Station(stOpt.Route.DestID)
		candidate := buildListingResult(rec, stOpt, destSt, req.Office, workdays, walkMaxM, bpPtr)
		if am, okAM := s.amenities[rec.ID]; okAM {
			amCopy := am
			candidate.Amenities = &amCopy
		}
		if existing, exists := bestByListing[rec.ID]; !exists || isBetterCommuteOption(candidate, existing) {
			bestByListing[rec.ID] = candidate
		}
	}

	items := make([]ListingResult, 0, len(req.ListingIDs))
	for _, id := range req.ListingIDs {
		if item, ok := bestByListing[id]; ok {
			if req.OfficeB != nil {
				if itemB, okB := bestBByListing[id]; okB {
					am := item.Amenities
					item = mergeDualListingResult(item, itemB)
					item.Amenities = am
				}
			}
			items = append(items, item)
		} else if _, pinned := selections[id]; pinned {
			return CompareResponse{}, fmt.Errorf("%w for listing %s. Refresh your search and choose the route again", ErrCompareRouteUnavailable, id)
		}
	}

	summary := buildCompareSummary(items)

	return CompareResponse{
		Office:           req.Office,
		OfficeB:          req.OfficeB,
		Workdays:         workdays,
		WalkMaxM:         walkMaxM,
		NearestStations:  nearest,
		NearestStationsB: nearestB,
		Items:            items,
		Summary:          summary,
	}, nil
}

func indexCompareRouteSelections(req CompareRequest) (map[string]CompareRouteSelection, error) {
	if len(req.RouteSelections) == 0 {
		return nil, nil
	}
	if len(req.RouteSelections) > 3 || len(req.RouteSelections) > len(req.ListingIDs) {
		return nil, fmt.Errorf("%w: at most one route per listing can be selected", ErrInvalidCompareRouteSelection)
	}
	selections := make(map[string]CompareRouteSelection, len(req.RouteSelections))
	for _, selection := range req.RouteSelections {
		if !compareIDPattern.MatchString(selection.ListingID) ||
			!compareIDPattern.MatchString(selection.OriginStationID) ||
			!compareIDPattern.MatchString(selection.DestStationID) {
			return nil, fmt.Errorf("%w: listing_id, origin_station_id and dest_station_id must be valid IDs", ErrInvalidCompareRouteSelection)
		}
		if !slices.Contains(req.ListingIDs, selection.ListingID) {
			return nil, fmt.Errorf("%w: listing %s is missing from listing_ids", ErrInvalidCompareRouteSelection, selection.ListingID)
		}
		if _, duplicate := selections[selection.ListingID]; duplicate {
			return nil, fmt.Errorf("%w: listing %s has more than one route", ErrInvalidCompareRouteSelection, selection.ListingID)
		}
		selections[selection.ListingID] = selection
	}
	return selections, nil
}

func (s *Service) computeBestStationOptions(nearest []NearestStation, maxMinutes int, walkMaxM int) map[string]ReachableStation {
	best := make(map[string]ReachableStation)
	for _, ns := range nearest {
		for stationID, candidate := range s.stationOptionsToDestination(ns, maxMinutes, walkMaxM) {
			if prev, exists := best[stationID]; !exists || isBetterStationOption(candidate, prev) {
				best[stationID] = candidate
			}
		}
	}
	return best
}

func (s *Service) stationOptionsToDestination(ns NearestStation, maxMinutes int, walkMaxM int) map[string]ReachableStation {
	officeAccess := transit.CalculateOfficeAccess(ns.DistanceM, walkMaxM)
	maxRail := -1
	if maxMinutes >= 0 {
		maxRail = maxMinutes - officeAccess.Minutes
		if maxRail < 0 {
			return nil
		}
	}
	routes, err := s.graph.ReachableToDest(ns.Station.ID, maxRail)
	if err != nil {
		return nil
	}

	options := make(map[string]ReachableStation, len(routes))
	for stationID, route := range routes {
		stationCommuteMins := route.TotalRailMinutes + officeAccess.Minutes
		if len(route.StationIDs) > 1 {
			stationCommuteMins += transit.DefaultWaitMinutes
		}
		if maxMinutes >= 0 && stationCommuteMins > maxMinutes {
			continue
		}
		st, ok := s.graph.Station(stationID)
		if !ok {
			continue
		}
		var spPtr *StationPortalPrices
		if sp, hasSP := s.portalPrices.Stations[stationID]; hasSP {
			spPtr = &sp
		}
		options[stationID] = ReachableStation{
			Station:             st,
			ZoneColor:           zoneColorForMinutes(stationCommuteMins),
			CommuteMins:         stationCommuteMins,
			OneWayFareTHB:       route.FareTHB,
			Transfers:           route.TransferCount,
			Route:               route,
			OfficeAccess:        officeAccess,
			StationPortalPrices: spPtr,
		}
	}
	return options
}

func isBetterStationOption(cand, prev ReachableStation) bool {
	candWalk := cand.OfficeAccess.Mode == "walk"
	prevWalk := prev.OfficeAccess.Mode == "walk"
	if candWalk != prevWalk {
		if candWalk && cand.CommuteMins <= prev.CommuteMins+3 {
			return true
		}
		if prevWalk && prev.CommuteMins <= cand.CommuteMins+3 {
			return false
		}
	}

	if cand.CommuteMins != prev.CommuteMins {
		return cand.CommuteMins < prev.CommuteMins
	}
	candCost := cand.OneWayFareTHB + cand.OfficeAccess.OneWayCostTHB
	prevCost := prev.OneWayFareTHB + prev.OfficeAccess.OneWayCostTHB
	if candCost != prevCost {
		return candCost < prevCost
	}
	return cand.Route.DestID < prev.Route.DestID
}

func zoneColorForMinutes(mins int) string {
	switch {
	case mins <= 20:
		return "green"
	case mins <= 35:
		return "yellow"
	case mins <= 45:
		return "orange"
	default:
		return "red"
	}
}

// isBetterCommuteOption picks the best transit route for a single building across multiple nearby stations.
func isBetterCommuteOption(a, b ListingResult) bool {
	if a.Cost.MonthlyCommuteTHB != b.Cost.MonthlyCommuteTHB {
		// Prefer faster route if cost difference is tiny, else prefer lower monthly commute cost
		if a.Cost.OneWayMinutes+3 < b.Cost.OneWayMinutes {
			return true
		}
		if b.Cost.OneWayMinutes+3 < a.Cost.OneWayMinutes {
			return false
		}
		return a.Cost.MonthlyCommuteTHB < b.Cost.MonthlyCommuteTHB
	}
	if a.Cost.OneWayMinutes != b.Cost.OneWayMinutes {
		return a.Cost.OneWayMinutes < b.Cost.OneWayMinutes
	}
	return a.ID < b.ID
}

func effectiveMinutes(l ListingResult) int {
	if l.CommuteB != nil {
		return max(l.Cost.OneWayMinutes, l.CommuteB.Cost.OneWayMinutes)
	}
	return l.Cost.OneWayMinutes
}

func effectiveAvgMinutes(l ListingResult) int {
	if l.CommuteB != nil {
		return l.AvgOneWayMinutes
	}
	return l.Cost.OneWayMinutes
}

func effectiveCommuteCost(l ListingResult) int {
	if l.CommuteB != nil {
		return l.CombinedMonthlyCommuteTHB
	}
	return l.Cost.MonthlyCommuteTHB
}

func effectiveWalkScore(l ListingResult) int {
	if l.Amenities != nil {
		return l.Amenities.Score
	}
	return 0
}

func effectiveTrueCost(l ListingResult) int {
	if l.CommuteB != nil {
		if l.CombinedMonthlyTotalTHB > 0 {
			return l.CombinedMonthlyTotalTHB
		}
		return l.CombinedMonthlyCommuteTHB
	}
	return l.Cost.TrueMonthlyCostTHB
}

func effectiveMonthlyCommuteHours(l ListingResult) float64 {
	if l.CommuteB != nil {
		return l.Cost.MonthlyCommuteHours + l.CommuteB.Cost.MonthlyCommuteHours
	}
	return l.Cost.MonthlyCommuteHours
}

func sortListings(listings []ListingResult, sortBy string) {
	sort.Slice(listings, func(i, j int) bool {
		a, b := listings[i], listings[j]
		aMins, bMins := effectiveMinutes(a), effectiveMinutes(b)
		aAvg, bAvg := effectiveAvgMinutes(a), effectiveAvgMinutes(b)
		aCommute, bCommute := effectiveCommuteCost(a), effectiveCommuteCost(b)
		switch sortBy {
		case "walkability":
			aScore, bScore := effectiveWalkScore(a), effectiveWalkScore(b)
			if aScore != bScore {
				return aScore > bScore
			}
		case "commute_cost":
			if aCommute != bCommute {
				return aCommute < bCommute
			}
			if aMins != bMins {
				return aMins < bMins
			}
			if aAvg != bAvg {
				return aAvg < bAvg
			}
			return a.ID < b.ID
		case "true_cost":
			if a.MonthlyTotalTHB != b.MonthlyTotalTHB {
				return a.MonthlyTotalTHB > 0 && (b.MonthlyTotalTHB == 0 || a.MonthlyTotalTHB < b.MonthlyTotalTHB)
			}
		}
		if aMins != bMins {
			return aMins < bMins
		}
		if aAvg != bAvg {
			return aAvg < bAvg
		}
		if aCommute != bCommute {
			return aCommute < bCommute
		}
		return a.ID < b.ID
	})
}

func buildCompareSummary(items []ListingResult) CompareSummary {
	if len(items) == 0 {
		return CompareSummary{}
	}
	lowestCost := items[0]
	highestCost := items[0]
	lowestCommute := items[0]
	highestCommute := items[0]
	fastest := items[0]
	minHours := effectiveMonthlyCommuteHours(items[0])
	maxHours := minHours

	for _, it := range items[1:] {
		itTrue := effectiveTrueCost(it)
		lowTrue := effectiveTrueCost(lowestCost)
		itMins := effectiveMinutes(it)
		itCommute := effectiveCommuteCost(it)
		itHours := effectiveMonthlyCommuteHours(it)

		if itTrue < lowTrue || (itTrue == lowTrue && itMins < effectiveMinutes(lowestCost)) {
			lowestCost = it
		}
		if itTrue > effectiveTrueCost(highestCost) {
			highestCost = it
		}
		lowCommute := effectiveCommuteCost(lowestCommute)
		if itCommute < lowCommute || (itCommute == lowCommute && itMins < effectiveMinutes(lowestCommute)) {
			lowestCommute = it
		}
		if itCommute > effectiveCommuteCost(highestCommute) {
			highestCommute = it
		}
		fastMins := effectiveMinutes(fastest)
		if itMins < fastMins || (itMins == fastMins && itCommute < effectiveCommuteCost(fastest)) {
			fastest = it
		}
		if itHours < minHours {
			minHours = itHours
		}
		if itHours > maxHours {
			maxHours = itHours
		}
	}

	hoursSaved := math.Round((maxHours-minHours)*10) / 10

	return CompareSummary{
		LowestTrueCostID:            lowestCost.ID,
		LowestCommuteCostID:         lowestCommute.ID,
		FastestCommuteID:            fastest.ID,
		MaxMonthlySavingsTHB:        effectiveTrueCost(highestCost) - effectiveTrueCost(lowestCost),
		MaxMonthlyCommuteSavingsTHB: effectiveCommuteCost(highestCommute) - effectiveCommuteCost(lowestCommute),
		MaxMonthlyHoursSaved:        hoursSaved,
	}
}
