package db

import (
	"io/fs"
	"testing"

	"github.com/tk/bangkok-commute-map/backend/data"
)

func TestCountEmbeddedDataset(t *testing.T) {
	stationsJSON, err := fs.ReadFile(data.FS, "stations.json")
	if err != nil {
		t.Fatalf("read embedded stations.json: %v", err)
	}
	listingsJSON, err := fs.ReadFile(data.FS, "listings.json")
	if err != nil {
		t.Fatalf("read embedded listings.json: %v", err)
	}
	accessJSON, err := fs.ReadFile(data.FS, "listing_station_access.json")
	if err != nil {
		t.Fatalf("read embedded listing_station_access.json: %v", err)
	}

	got, err := countEmbeddedDataset(stationsJSON, listingsJSON, accessJSON)
	if err != nil {
		t.Fatalf("countEmbeddedDataset failed: %v", err)
	}
	if got.stations < 190 {
		t.Errorf("expected >= 190 stations, got %d", got.stations)
	}
	if got.listings < 3000 {
		t.Errorf("expected >= 3000 listings, got %d", got.listings)
	}
	if got.access < 10000 {
		t.Errorf("expected >= 10000 OSRM walking links, got %d", got.access)
	}
	if got.listingURLs < 2300 {
		t.Errorf("expected >= 2300 direct listing URLs, got %d", got.listingURLs)
	}
	if got.stationURLs < 190 {
		t.Errorf("expected >= 190 stations with portal URLs, got %d", got.stationURLs)
	}
}
