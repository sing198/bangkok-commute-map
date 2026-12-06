package http

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/tk/bangkok-commute-map/backend/internal/commute"
	"github.com/tk/bangkok-commute-map/backend/internal/transit"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func TestPresetsEndpointAndTimingHeader(t *testing.T) {
	router := NewRouter(nil, nil, nil, "http://localhost:5173,https://demo.vercel.app")

	req := httptest.NewRequest(http.MethodGet, "/api/presets", nil)
	req.Header.Set("Origin", "https://demo.vercel.app")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rec.Code)
	}
	if rec.Header().Get("X-Query-Time-Ms") == "" {
		t.Errorf("expected X-Query-Time-Ms header to be populated")
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://demo.vercel.app" {
		t.Errorf("expected matched CORS origin, got %q", got)
	}

	var body struct {
		Presets []OfficePreset `json:"presets"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal presets: %v", err)
	}
	if len(body.Presets) < 6 {
		t.Errorf("expected at least 6 Bangkok office presets, got %d", len(body.Presets))
	}
}

func TestHealthEndpointDegradesGracefullyWhenPoolNil(t *testing.T) {
	router := NewRouter(nil, nil, nil, "*")

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when PostGIS pool is nil, got %d", rec.Code)
	}
}

func TestSearchAndCompareValidation(t *testing.T) {
	router := NewRouter(nil, nil, nil, "*")

	// Without commuteSvc initialized, returns 503 cleanly.
	req := httptest.NewRequest(http.MethodGet, "/api/commute/search?lat=13.7367&lng=100.5603", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when commute service is nil, got %d", rec.Code)
	}

	// Compare returns 503 when service is nil.
	payload := bytes.NewBufferString(`{"office":{"lat":13.7367,"lng":100.5603},"listing_ids":["LST_001","LST_002"]}`)
	req2 := httptest.NewRequest(http.MethodPost, "/api/commute/compare", payload)
	req2.Header.Set("Content-Type", "application/json")
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when commute service is nil, got %d", rec2.Code)
	}
}

func TestCompareRejectsInvalidRouteSelections(t *testing.T) {
	// Invalid route selections must be rejected before the service reads the database.
	svc := commute.NewService(nil, nil, nil)
	router := NewRouter(nil, nil, svc, "*")
	payload := bytes.NewBufferString(`{
		"office":{"lat":13.7367,"lng":100.5603},
		"listing_ids":["LST_1908","LST_2968"],
		"route_selections":[
			{"listing_id":"LST_1908","origin_station_id":"MRT_BL23","dest_station_id":"MRT_BL22"},
			{"listing_id":"LST_1908","origin_station_id":"BTS_E5","dest_station_id":"BTS_E4"}
		]
	}`)
	req := httptest.NewRequest(http.MethodPost, "/api/commute/compare", payload)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var body struct {
		Code  string `json:"code"`
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("expected structured JSON error, got %q (%v)", rec.Body.String(), err)
	}
	if rec.Code != http.StatusBadRequest || body.Code != "invalid_route_selection" || body.Error == "" {
		t.Fatalf("expected duplicate route selection to fail with a 400 response, got %d %q", rec.Code, rec.Body.String())
	}
}

func TestTransitNetworkEndpoint(t *testing.T) {
	stations := []transit.Station{
		{ID: "BTS_CEN", NameTH: "สยาม", NameEN: "Siam", LineCode: "BTS_SUK", Operator: "BTS", Lat: 13.7456, Lng: 100.5341},
		{ID: "BTS_E4", NameTH: "อโศก", NameEN: "Asok", LineCode: "BTS_SUK", Operator: "BTS", Lat: 13.7370, Lng: 100.5603},
		{ID: "BTS_S1", NameTH: "ราชดำริ", NameEN: "Ratchadamri", LineCode: "BTS_SIL", Operator: "BTS", Lat: 13.7394, Lng: 100.5393},
		{ID: "BTS_G2", NameTH: "เจริญนคร", NameEN: "Charoen Nakhon", LineCode: "BTS_GOLD", Operator: "BTS_GOLD", Lat: 13.7267, Lng: 100.5105},
		{ID: "SRT_RN01", NameTH: "กรุงเทพอภิวัฒน์", NameEN: "Krung Thep Aphiwat", LineCode: "SRT_DR", Operator: "SRT_RED", Lat: 13.8040, Lng: 100.5422},
		{ID: "SRT_RW02", NameTH: "บางซ่อน", NameEN: "Bang Son", LineCode: "SRT_LR", Operator: "SRT_RED", Lat: 13.8204, Lng: 100.5318},
	}
	edges := []transit.Edge{
		{From: "BTS_CEN", To: "BTS_E4", TravelMinutes: 6, IsTransfer: false},
		{From: "BTS_E4", To: "BTS_CEN", TravelMinutes: 6, IsTransfer: false},
		{From: "BTS_CEN", To: "BTS_S1", TravelMinutes: 2, IsTransfer: false},
		{From: "BTS_S1", To: "BTS_CEN", TravelMinutes: 2, IsTransfer: false},
		{From: "SRT_RN01", To: "SRT_RW02", TravelMinutes: 4, IsTransfer: false},
		{From: "SRT_RW02", To: "SRT_RN01", TravelMinutes: 4, IsTransfer: false},
	}
	graph := transit.NewGraph(stations, edges, nil)
	svc := commute.NewService(nil, graph, nil)
	router := NewRouter(nil, nil, svc, "*")

	req := httptest.NewRequest(http.MethodGet, "/api/transit/network", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Stations []transit.Station     `json:"stations"`
		Edges    []transit.NetworkEdge `json:"edges"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal transit network: %v", err)
	}
	if len(body.Stations) != 6 {
		t.Fatalf("expected 6 stations, got %d", len(body.Stations))
	}
	if len(body.Edges) != 3 {
		t.Fatalf("expected 3 deduplicated undirected edges, got %d", len(body.Edges))
	}

	lineByPair := map[string]string{}
	for _, e := range body.Edges {
		a, b := e.From, e.To
		if a > b {
			a, b = b, a
		}
		lineByPair[a+"|"+b] = e.LineCode
	}
	if got := lineByPair["BTS_CEN|BTS_S1"]; got != "BTS_SIL" {
		t.Errorf("expected BTS_CEN|BTS_S1 to resolve to BTS_SIL, got %q", got)
	}
	if got := lineByPair["SRT_RN01|SRT_RW02"]; got != "SRT_LR" {
		t.Errorf("expected SRT_RN01|SRT_RW02 to resolve to SRT_LR, got %q", got)
	}
}

func TestSearchDualOfficeValidation(t *testing.T) {
	svc := commute.NewService(nil, nil, nil)
	router := NewRouter(nil, nil, svc, "*")

	// Providing only lat_b without lng_b must fail fast with 400.
	req := httptest.NewRequest(http.MethodGet, "/api/commute/search?lat=13.7367&lng=100.5603&lat_b=13.7285", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when lng_b is missing in dual mode, got %d: %s", rec.Code, rec.Body.String())
	}

	// Out-of-Bangkok lat_b must fail with 400.
	req2 := httptest.NewRequest(http.MethodGet, "/api/commute/search?lat=13.7367&lng=100.5603&lat_b=18.7883&lng_b=98.9853", nil)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for out-of-Bangkok lat_b, got %d: %s", rec2.Code, rec2.Body.String())
	}

	// Out-of-Bangkok office_b in POST /api/commute/compare must fail with 400.
	payload := bytes.NewBufferString(`{"office":{"lat":13.7367,"lng":100.5603},"office_b":{"lat":18.7883,"lng":98.9853},"listing_ids":["LST_001","LST_002"]}`)
	req3 := httptest.NewRequest(http.MethodPost, "/api/commute/compare", payload)
	req3.Header.Set("Content-Type", "application/json")
	rec3 := httptest.NewRecorder()
	router.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for out-of-Bangkok office_b in compare, got %d: %s", rec3.Code, rec3.Body.String())
	}
}
