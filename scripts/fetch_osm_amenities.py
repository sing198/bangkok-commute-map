#!/usr/bin/env python3
"""
Fetch real Bangkok neighborhood POIs from OpenStreetMap (Overpass API) and compute
walkability / amenity proximity scores for all curated buildings in backend/data/listings.json.

Categories fetched across Greater Bangkok:
  1. Convenience stores (7-Eleven, Tops Daily, Mini Big C, Lawson, CJ MORE, etc.)
  2. Supermarkets (Tops, Gourmet Market, Villa Market, Big C, Lotus's, Foodland, MaxValu)
  3. Shopping malls & department stores (Central, Terminal 21, ICONSIAM, EmQuartier, etc.)
  4. Named public parks (Lumphini, Benjakitti, Chatuchak, Suan Luang Rama IX, etc.)
  5. Named hospitals (Bumrungrad, Samitivej, BNH, Paolo, Vibhavadi, Ramathibodi, etc.)

Usage:
  python3 scripts/fetch_osm_amenities.py
"""

from __future__ import annotations

import datetime as dt
import json
import math
import pathlib
import subprocess
import sys
import time
import urllib.parse
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
LISTINGS_PATH = ROOT / "backend" / "data" / "listings.json"
OUT_PATH = ROOT / "backend" / "data" / "listing_amenities.json"

OVERPASS_ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]

# Walking detour factor from straight-line to realistic Bangkok soi walk distance
WALK_DETOUR = 1.25


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.asin(math.sqrt(a))


def query_overpass(ql: str, label: str) -> list[dict]:
    """Run an Overpass QL query using curl (uses macOS system certs cleanly) with mirror fallback."""
    encoded = urllib.parse.urlencode({"data": ql})
    last_err = ""
    for attempt in range(2):
        for ep in OVERPASS_ENDPOINTS:
            try:
                cmd = [
                    "curl",
                    "-sS",
                    "--fail-with-body",
                    "--max-time",
                    "90",
                    "-A",
                    "BangkokCommuteMap/1.0 (https://bangkok-commute-map.vercel.app)",
                    "-H",
                    "Content-Type: application/x-www-form-urlencoded",
                    "--data",
                    encoded,
                    ep,
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
                if proc.returncode == 0 and proc.stdout.strip().startswith("{"):
                    data = json.loads(proc.stdout)
                    elements = data.get("elements", [])
                    print(f"  [{label}] {len(elements)} raw OSM elements from {ep}", flush=True)
                    return elements
                last_err = f"{ep}: rc={proc.returncode} {proc.stderr[:180] or proc.stdout[:180]}"
                print(f"  [{label}] mirror retry ({last_err})", flush=True)
            except Exception as exc:
                last_err = f"{ep}: {exc}"
                print(f"  [{label}] exception ({last_err})", flush=True)
            time.sleep(1.5)
        time.sleep(3.0)
    raise RuntimeError(f"Overpass query failed for {label}: {last_err}")


def extract_poi(el: dict, fallback_th: str, fallback_en: str) -> dict | None:
    lat = el.get("lat")
    lng = el.get("lon")
    if lat is None or lng is None:
        center = el.get("center") or {}
        lat = center.get("lat")
        lng = center.get("lon")
    if lat is None or lng is None:
        return None
    tags = el.get("tags") or {}
    name = (tags.get("name") or "").strip()
    name_th = (tags.get("name:th") or name or tags.get("brand:th") or tags.get("brand") or fallback_th).strip()
    name_en = (tags.get("name:en") or tags.get("brand:en") or tags.get("brand") or name or fallback_en).strip()
    # Normalize common Thai convenience store brands for ultra-clean badges
    low = f"{name} {name_en} {tags.get('brand', '')}".lower()
    if fallback_en == "Convenience Store":
        if "7-eleven" in low or "7-11" in low or "เซเว่น" in low:
            name_th, name_en = "7-Eleven", "7-Eleven"
        elif "lotus" in low or "โลตัส" in low:
            name_th, name_en = "Lotus's Go Fresh", "Lotus's Go Fresh"
        elif "big c" in low or "บิ๊กซี" in low:
            name_th, name_en = "Mini Big C", "Mini Big C"
        elif "tops" in low or "ท็อปส์" in low:
            name_th, name_en = "Tops Daily", "Tops Daily"
        elif "lawson" in low or "ลอว์สัน" in low:
            name_th, name_en = "Lawson 108", "Lawson 108"
        elif "cj " in low or "ซีเจ" in low:
            name_th, name_en = "CJ MORE", "CJ MORE"
        elif "familymart" in low or "family mart" in low:
            name_th, name_en = "FamilyMart", "FamilyMart"
    return {
        "lat": float(lat),
        "lng": float(lng),
        "name_th": name_th[:48],
        "name_en": name_en[:48],
    }


def build_grid(pois: list[dict], cell_deg: float = 0.015) -> dict[tuple[int, int], list[dict]]:
    grid: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for p in pois:
        gx = int(math.floor(p["lat"] / cell_deg))
        gy = int(math.floor(p["lng"] / cell_deg))
        grid[(gx, gy)].append(p)
    return grid


def find_nearest_and_count(
    lat: float,
    lng: float,
    grid: dict[tuple[int, int], list[dict]],
    max_dist_m: int,
    count_radius_m: int = 0,
    cell_deg: float = 0.015,
) -> tuple[int, str, str, float, float, int]:
    """Return (nearest_walk_m, name_th, name_en, poi_lat, poi_lng, count_within_radius)."""
    gx = int(math.floor(lat / cell_deg))
    gy = int(math.floor(lng / cell_deg))
    span = max(1, int(math.ceil((max_dist_m / 111000.0) / cell_deg)) + 1)

    best_d = 1e9
    best_th = ""
    best_en = ""
    best_lat = 0.0
    best_lng = 0.0
    cnt = 0
    # Convert walk thresholds back to straight-line for fast filter
    max_straight = max_dist_m / WALK_DETOUR
    count_straight = count_radius_m / WALK_DETOUR if count_radius_m > 0 else 0.0

    for dx in range(-span, span + 1):
        for dy in range(-span, span + 1):
            bucket = grid.get((gx + dx, gy + dy))
            if not bucket:
                continue
            for p in bucket:
                d = haversine_m(lat, lng, p["lat"], p["lng"])
                if d <= max_straight and d < best_d:
                    best_d = d
                    best_th = p["name_th"]
                    best_en = p["name_en"]
                    best_lat = p["lat"]
                    best_lng = p["lng"]
                if count_straight > 0 and d <= count_straight:
                    cnt += 1

    if best_d >= 1e9:
        return 0, "", "", 0.0, 0.0, cnt

    walk_m = max(20, int(round((best_d * WALK_DETOUR) / 10.0) * 10))
    if walk_m > max_dist_m:
        return 0, "", "", 0.0, 0.0, cnt
    return walk_m, best_th, best_en, round(best_lat, 5), round(best_lng, 5), cnt


def score_decay(dist_m: int, ideal_m: int, max_m: int, max_pts: float) -> float:
    if dist_m <= 0 or dist_m > max_m:
        return 0.0
    if dist_m <= ideal_m:
        return max_pts
    ratio = (max_m - dist_m) / float(max_m - ideal_m)
    return max(0.0, max_pts * ratio)


def main() -> int:
    listings = json.loads(LISTINGS_PATH.read_text(encoding="utf-8"))
    lats = [float(b["lat"]) for b in listings]
    lngs = [float(b["lng"]) for b in listings]
    pad = 0.03
    bbox = f"{min(lats)-pad:.4f},{min(lngs)-pad:.4f},{max(lats)+pad:.4f},{max(lngs)+pad:.4f}"
    print(f"Loaded {len(listings)} buildings; Greater Bangkok Overpass bbox = {bbox}", flush=True)

    # Fetch 5 clean POI categories politely
    queries = {
        "convenience": (
            f"[out:json][timeout:60];(node[\"shop\"=\"convenience\"]({bbox});way[\"shop\"=\"convenience\"]({bbox}););out center;",
            "ร้านสะดวกซื้อ",
            "Convenience Store",
        ),
        "supermarket": (
            f"[out:json][timeout:60];(node[\"shop\"=\"supermarket\"]({bbox});way[\"shop\"=\"supermarket\"]({bbox}););out center;",
            "ซูเปอร์มาร์เก็ต",
            "Supermarket",
        ),
        "mall": (
            f"[out:json][timeout:60];(node[\"shop\"~\"^(mall|department_store)$\"][\"name\"]({bbox});way[\"shop\"~\"^(mall|department_store)$\"][\"name\"]({bbox});relation[\"shop\"~\"^(mall|department_store)$\"][\"name\"]({bbox}););out center;",
            "ห้างสรรพสินค้า",
            "Shopping Mall",
        ),
        "park": (
            f"[out:json][timeout:60];(node[\"leisure\"=\"park\"][\"name\"]({bbox});way[\"leisure\"=\"park\"][\"name\"]({bbox});relation[\"leisure\"=\"park\"][\"name\"]({bbox}););out center;",
            "สวนสาธารณะ",
            "Park",
        ),
        "hospital": (
            f"[out:json][timeout:60];(node[\"amenity\"=\"hospital\"][\"name\"]({bbox});way[\"amenity\"=\"hospital\"][\"name\"]({bbox});relation[\"amenity\"=\"hospital\"][\"name\"]({bbox}););out center;",
            "โรงพยาบาล",
            "Hospital",
        ),
    }

    poi_grids: dict[str, dict[tuple[int, int], list[dict]]] = {}
    poi_counts: dict[str, int] = {}

    for key, (ql, fb_th, fb_en) in queries.items():
        elements = query_overpass(ql, key)
        parsed = []
        for el in elements:
            item = extract_poi(el, fb_th, fb_en)
            if item:
                parsed.append(item)
        poi_counts[key] = len(parsed)
        poi_grids[key] = build_grid(parsed)
        time.sleep(1.5)

    out_buildings: dict[str, dict] = {}
    scores: list[int] = []
    has_conv = 0
    has_super = 0
    has_mall = 0
    has_park = 0
    has_hosp = 0

    for b in listings:
        lid = b["id"]
        lat = float(b["lat"])
        lng = float(b["lng"])

        conv_m, conv_th, conv_en, conv_lat, conv_lng, conv_500 = find_nearest_and_count(
            lat, lng, poi_grids["convenience"], max_dist_m=1000, count_radius_m=500
        )
        super_m, super_th, super_en, super_lat, super_lng, _ = find_nearest_and_count(
            lat, lng, poi_grids["supermarket"], max_dist_m=1500
        )
        mall_m, mall_th, mall_en, mall_lat, mall_lng, _ = find_nearest_and_count(
            lat, lng, poi_grids["mall"], max_dist_m=2500
        )
        park_m, park_th, park_en, park_lat, park_lng, _ = find_nearest_and_count(
            lat, lng, poi_grids["park"], max_dist_m=2000
        )
        hosp_m, hosp_th, hosp_en, hosp_lat, hosp_lng, _ = find_nearest_and_count(
            lat, lng, poi_grids["hospital"], max_dist_m=3000
        )

        # Transparent 0–100 Neighborhood Walkability Score
        pts = 0.0
        pts += score_decay(conv_m, ideal_m=150, max_m=1000, max_pts=22.0)
        pts += min(8.0, conv_500 * 2.0)  # Up to 8 pts for 4+ convenience stores within 500m
        pts += score_decay(super_m, ideal_m=300, max_m=1500, max_pts=22.0)
        pts += score_decay(mall_m, ideal_m=500, max_m=2500, max_pts=18.0)
        pts += score_decay(park_m, ideal_m=500, max_m=2000, max_pts=15.0)
        pts += score_decay(hosp_m, ideal_m=700, max_m=3000, max_pts=15.0)
        score = int(round(min(100.0, max(0.0, pts))))
        scores.append(score)

        entry: dict[str, object] = {"score": score}
        if conv_m > 0:
            has_conv += 1
            entry["conv_m"] = conv_m
            entry["conv_th"] = conv_th
            entry["conv_en"] = conv_en
            entry["conv_lat"] = conv_lat
            entry["conv_lng"] = conv_lng
        if conv_500 > 0:
            entry["conv_500m"] = conv_500
        if super_m > 0:
            has_super += 1
            entry["super_m"] = super_m
            entry["super_th"] = super_th
            entry["super_en"] = super_en
            entry["super_lat"] = super_lat
            entry["super_lng"] = super_lng
        if mall_m > 0:
            has_mall += 1
            entry["mall_m"] = mall_m
            entry["mall_th"] = mall_th
            entry["mall_en"] = mall_en
            entry["mall_lat"] = mall_lat
            entry["mall_lng"] = mall_lng
        if park_m > 0:
            has_park += 1
            entry["park_m"] = park_m
            entry["park_th"] = park_th
            entry["park_en"] = park_en
            entry["park_lat"] = park_lat
            entry["park_lng"] = park_lng
        if hosp_m > 0:
            has_hosp += 1
            entry["hosp_m"] = hosp_m
            entry["hosp_th"] = hosp_th
            entry["hosp_en"] = hosp_en
            entry["hosp_lat"] = hosp_lat
            entry["hosp_lng"] = hosp_lng

        out_buildings[lid] = entry

    now = dt.datetime.now(dt.timezone.utc)
    payload = {
        "meta": {
            "generated_at": now.isoformat(),
            "updated_date": now.strftime("%Y-%m-%d"),
            "source": "OpenStreetMap Overpass",
            "walk_detour_factor": WALK_DETOUR,
            "total_buildings": len(out_buildings),
            "poi_counts": poi_counts,
        },
        "buildings": out_buildings,
    }
    OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    avg_score = sum(scores) / max(1, len(scores))
    size_kb = OUT_PATH.stat().st_size / 1024.0
    print(
        f"\nSaved {OUT_PATH} ({size_kb:.1f} KB) for {len(out_buildings)} buildings\n"
        f"  Avg Walkability Score: {avg_score:.1f}/100 (min={min(scores)}, max={max(scores)})\n"
        f"  Coverage: conv={has_conv}, super={has_super}, mall={has_mall}, park={has_park}, hosp={has_hosp}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
