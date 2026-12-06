#!/usr/bin/env python3
"""
Expand and enrich Bangkok Commute Map's real residential building dataset from
verified PropertyHub (condos) and RentHub (apartments/mansions) public pages
(robots.txt Allow: /), compute real pedestrian OSRM street walking distances
(routing.openstreetmap.de/routed-foot), and merge live building + station prices
directly into backend/data/portal_prices.json.

Safety & Integrity Guarantees:
  - NEVER deletes or renumbers existing listing IDs (preserves user price_reports FK).
  - Enriches unlinked existing buildings ONLY when both strict name matching AND
    verified coordinate proximity (<= 800m) match.
  - Adds ONLY real buildings with verified Greater Bangkok lat/lng, active real
    monthly rent, direct portal URL, and strict spatial/name de-duplication.
  - Uses real OSRM foot routing (not car U-turns) with bounded concurrency.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import re
import subprocess
import sys
import threading
import time
import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

USER_AGENT = "bangkok-commute-map-data-expander/1.1 (+https://github.com/sing198/bangkok-commute-map)"
OSRM_TABLE_BASE = "https://routing.openstreetmap.de/routed-foot/table/v1/foot"
NEXT_DATA_RE = re.compile(
    r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.DOTALL | re.IGNORECASE
)

MIN_APT_RENT = 1_500
MAX_APT_RENT = 120_000
MIN_CONDO_RENT = 3_500
MAX_CONDO_RENT = 400_000

BKK_LAT_MIN, BKK_LAT_MAX = 13.45, 14.12
BKK_LNG_MIN, BKK_LNG_MAX = 100.25, 100.98
BANGKOK_DETOUR_FACTOR = 1.40


def encode_url(raw_url: str) -> str:
    p = urllib.parse.urlsplit(raw_url.strip())
    path = urllib.parse.quote(urllib.parse.unquote(p.path), safe="/:@!$&'()*+,;=-._~")
    return urllib.parse.urlunsplit((p.scheme, p.netloc, path, p.query, p.fragment))


def canon_url(raw_url: str) -> str:
    if not raw_url:
        return ""
    p = urllib.parse.urlsplit(raw_url.strip())
    host = p.netloc.lower().removeprefix("www.")
    path = urllib.parse.unquote(p.path).rstrip("/").lower()
    return f"{host}{path}"


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def percentile(sorted_vals: list[float], p: float) -> float:
    if not sorted_vals:
        raise ValueError("empty list")
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    k = (len(sorted_vals) - 1) * (p / 100.0)
    f, c = math.floor(k), math.ceil(k)
    if f == c:
        return float(sorted_vals[int(k)])
    return float(sorted_vals[f] * (c - k) + sorted_vals[c] * (k - f))


def round_to_100(val: float) -> int:
    return int(round(val / 100.0) * 100)


def round_to_500(val: float) -> int:
    return int(round(val / 500.0) * 500)


def normalize_name(name: str) -> str:
    s = (name or "").lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9\u0e00-\u0e7f]+", " ", s)
    stop = {
        "condo", "condominium", "คอนโด", "คอนโดมิเนียม", "apartment", "apartments",
        "อพาร์ทเม้นท์", "อพาร์ตเมนต์", "อพาร์ทเมนท์", "mansion", "แมนชั่น", "แมนชัน",
        "residence", "เรสซิเดนซ์", "place", "เพลส", "house", "เฮาส์", "หอพัก", "ห้องพัก",
        "ให้เช่า", "ใกล้", "bts", "mrt", "arl", "srt", "the", "at", "bangkok", "กรุงเทพ",
        "โครงการ", "service", "serviced", "tower", "building", "อาคาร",
    }
    return " ".join(t for t in s.split() if t and t not in stop)


def names_match_strict(a_th: str, a_en: str, b_names: list[str]) -> bool:
    a_norms = [normalize_name(a_th), normalize_name(a_en)]
    a_norms = [n for n in a_norms if len(n) >= 4]
    if not a_norms:
        return False

    b_norms: list[str] = []
    for bn in b_names:
        if not bn:
            continue
        parts = [bn] + re.split(r"[-–—|/:,]", bn)
        for p in parts[:3]:
            nn = normalize_name(p)
            if len(nn) >= 4:
                b_norms.append(nn)

    for an in a_norms:
        a_toks = set(an.split())
        for bn in b_norms:
            if an == bn:
                return True
            b_toks = set(bn.split())
            if len(a_toks) >= 2 and len(b_toks) >= 2:
                jaccard = len(a_toks & b_toks) / len(a_toks | b_toks)
                if jaccard >= 0.72:
                    return True
            if len(an) >= 7 and (bn.startswith(an + " ") or an.startswith(bn + " ")):
                return True
    return False


def clean_title(raw: str, max_len: int = 72) -> str:
    s = re.sub(r"\s+", " ", (raw or "").strip())
    s = re.sub(r"\[[^\]]{0,40}\]", " ", s)
    s = re.sub(r"【[^】]{0,40}】", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" -–—|/,:")
    if len(s) > max_len:
        for sep in (" - ", " – ", " | ", " / ", " (", " ใกล้"):
            idx = s.find(sep)
            if 6 <= idx <= max_len:
                s = s[:idx].strip()
                break
    if len(s) > max_len:
        s = s[:max_len].rstrip(" -–—|/,:")
    return s


def parse_renthub_monthly(price_obj: Any) -> tuple[int, int] | None:
    if not isinstance(price_obj, dict):
        return None
    monthly = price_obj.get("monthly")
    if not isinstance(monthly, dict):
        return None
    mn = monthly.get("minPrice") or 0
    mx = monthly.get("maxPrice") or 0
    try:
        mn_i = int(round(float(mn)))
        mx_i = int(round(float(mx)))
    except (TypeError, ValueError):
        return None
    if mn_i <= 0 and mx_i > 0:
        mn_i = mx_i
    if mx_i <= 0 and mn_i > 0:
        mx_i = mn_i
    if mn_i <= 0:
        return None
    if mx_i < mn_i:
        mn_i, mx_i = mx_i, mn_i
    if not (MIN_APT_RENT <= mn_i <= MAX_APT_RENT and MIN_APT_RENT <= mx_i <= MAX_APT_RENT):
        return None
    return mn_i, mx_i


def parse_propertyhub_monthly_prices(listings_container: Any) -> tuple[list[int], list[float], list[int]]:
    items = []
    if isinstance(listings_container, dict):
        items = listings_container.get("listings") or []
    elif isinstance(listings_container, list):
        items = listings_container

    prices: list[int] = []
    areas: list[float] = []
    beds: list[int] = []
    for it in items:
        if not isinstance(it, dict):
            continue
        p = (it.get("price") or {}).get("forRent", {}).get("monthly", {}).get("price")
        if p is not None:
            try:
                pi = int(round(float(p)))
                if MIN_CONDO_RENT <= pi <= MAX_CONDO_RENT:
                    prices.append(pi)
            except (TypeError, ValueError):
                pass
        ri = it.get("roomInformation") or {}
        if isinstance(ri, dict):
            area = ri.get("roomArea")
            if area is not None:
                try:
                    af = float(area)
                    if 14.0 <= af <= 300.0:
                        areas.append(af)
                except (TypeError, ValueError):
                    pass
            nb = ri.get("numberOfBed")
            if nb is not None:
                try:
                    nbi = int(nb)
                    if 0 <= nbi <= 4:
                        beds.append(nbi)
                except (TypeError, ValueError):
                    pass
    return prices, areas, beds


class PoliteFetcher:
    def __init__(self, delay_s: float = 0.10, timeout_s: int = 18):
        self.delay_s = delay_s
        self.timeout_s = timeout_s
        self.rate_limited = threading.Event()
        self._lock = threading.Lock()
        self.ok_count = 0
        self.err_count = 0
        self.not_found_count = 0

    def fetch_next_data(self, raw_url: str) -> dict[str, Any] | None:
        if self.rate_limited.is_set() or not raw_url:
            return None
        if self.delay_s > 0:
            time.sleep(self.delay_s)

        url = encode_url(raw_url)
        for attempt in range(2):
            try:
                proc = subprocess.run(
                    [
                        "curl", "-sS", "-L",
                        "--max-time", str(self.timeout_s),
                        "-A", USER_AGENT,
                        "-w", "\n__HTTP_STATUS__:%{http_code}",
                        url,
                    ],
                    capture_output=True,
                    text=True,
                )
            except Exception:
                if attempt == 0:
                    time.sleep(0.5)
                    continue
                with self._lock:
                    self.err_count += 1
                return None

            out = proc.stdout
            marker = "\n__HTTP_STATUS__:"
            status = 0
            body = out
            if marker in out:
                body, st_str = out.rsplit(marker, 1)
                try:
                    status = int(st_str.strip())
                except ValueError:
                    status = 0

            if status == 0 and proc.returncode == 6:
                self.rate_limited.set()
                with self._lock:
                    self.err_count += 1
                return None
            if status in (429, 403):
                self.rate_limited.set()
                with self._lock:
                    self.err_count += 1
                return None
            if status == 404:
                with self._lock:
                    self.not_found_count += 1
                return None
            if status != 200 or not body:
                if attempt == 0:
                    time.sleep(0.5)
                    continue
                with self._lock:
                    self.err_count += 1
                return None

            m = NEXT_DATA_RE.search(body)
            if not m:
                with self._lock:
                    self.err_count += 1
                return None
            try:
                nd = json.loads(m.group(1))
                with self._lock:
                    self.ok_count += 1
                return nd.get("props", {}).get("pageProps", {})
            except json.JSONDecodeError:
                with self._lock:
                    self.err_count += 1
                return None
        return None


def fetch_osrm_table(
    sources: list[tuple[float, float]],
    destinations: list[tuple[float, float]],
    timeout_s: int = 16,
) -> list[list[float | None]] | None:
    coords = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in (sources + destinations))
    src_idx = ";".join(str(i) for i in range(len(sources)))
    dst_idx = ";".join(str(len(sources) + j) for j in range(len(destinations)))
    url = f"{OSRM_TABLE_BASE}/{coords}?sources={src_idx}&destinations={dst_idx}&annotations=distance"

    for attempt in range(2):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "--max-time", str(timeout_s), "-A", USER_AGENT, url],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                if data.get("code") == "Ok" and "distances" in data:
                    return data["distances"]
        except Exception:
            pass
        time.sleep(0.5 * (attempt + 1))
    return None


def with_page(url: str, page: int) -> str:
    if page <= 1:
        return url
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}page={page}"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Expand Bangkok Commute Map with verified real buildings, OSRM distances & live portal prices."
    )
    parser.add_argument("--stations", type=Path, default=Path("backend/data/stations.json"))
    parser.add_argument("--listings", type=Path, default=Path("backend/data/listings.json"))
    parser.add_argument("--access", type=Path, default=Path("backend/data/listing_station_access.json"))
    parser.add_argument("--portal-prices", type=Path, default=Path("backend/data/portal_prices.json"))
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--osrm-workers", type=int, default=1)
    parser.add_argument("--delay", type=float, default=0.14)
    parser.add_argument("--pages", type=int, default=2, help="Station catalog pages to harvest (1-3)")
    parser.add_argument("--max-new-condos", type=int, default=1000)
    parser.add_argument("--max-new-apts", type=int, default=1000)
    args = parser.parse_args()

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    stations: list[dict[str, Any]] = json.loads(args.stations.read_text(encoding="utf-8"))
    listings: list[dict[str, Any]] = json.loads(args.listings.read_text(encoding="utf-8"))
    access_rows: list[dict[str, Any]] = json.loads(args.access.read_text(encoding="utf-8"))
    portal_data: dict[str, Any] = (
        json.loads(args.portal_prices.read_text(encoding="utf-8"))
        if args.portal_prices.exists()
        else {"meta": {}, "buildings": {}, "stations": {}}
    )
    portal_buildings: dict[str, dict[str, Any]] = portal_data.setdefault("buildings", {})
    portal_stations: dict[str, dict[str, Any]] = portal_data.setdefault("stations", {})

    st_by_id = {s["id"]: s for s in stations}
    existing_urls = {canon_url(l.get("listing_url") or "") for l in listings if l.get("listing_url")}

    existing_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for l in listings:
        sid = l.get("nearest_station_id")
        if sid:
            existing_counts[sid][l.get("property_type") or "condo"] += 1

    fetcher = PoliteFetcher(delay_s=args.delay)

    # ------------------------------------------------------------------
    # Phase 1: Harvest unique station pages (page 1..N) + refresh station benchmarks
    # ------------------------------------------------------------------
    unique_condo_urls: dict[str, list[str]] = defaultdict(list)
    unique_apt_urls: dict[str, list[str]] = defaultdict(list)
    for s in stations:
        if s.get("portal_condo_url"):
            unique_condo_urls[s["portal_condo_url"]].append(s["id"])
        if s.get("portal_apt_url"):
            unique_apt_urls[s["portal_apt_url"]].append(s["id"])

    station_jobs: list[tuple[str, str, list[str], int]] = []
    for url, sids in unique_condo_urls.items():
        station_jobs.append(("condo", url, sids, 1))
    for url, sids in unique_apt_urls.items():
        station_jobs.append(("apartment", url, sids, 1))

    print(
        f"Phase 1a: Harvesting page 1 of {len(station_jobs)} unique station pages "
        f"({len(unique_condo_urls)} condo, {len(unique_apt_urls)} apartment)..."
    )
    t0 = time.time()

    ph_projects: dict[str, dict[str, Any]] = {}
    ph_by_station: dict[str, list[str]] = defaultdict(list)
    rh_apts: dict[str, dict[str, Any]] = {}
    rh_by_station: dict[str, list[str]] = defaultdict(list)
    next_page_jobs: list[tuple[str, str, list[str], int]] = []

    def harvest_station(
        job: tuple[str, str, list[str], int]
    ) -> tuple[str, str, list[str], int, list[dict[str, Any]], dict[str, Any] | None, int]:
        kind, base_url, sids, page = job
        url = with_page(base_url, page)
        pp = fetcher.fetch_next_data(url)
        if not pp:
            return kind, base_url, sids, page, [], None, 1

        found: list[dict[str, Any]] = []
        station_summary: dict[str, Any] | None = None
        total_pages = 1

        if kind == "condo":
            seen_slugs: set[str] = set()
            if page == 1:
                zone = pp.get("zone") or {}
                nearby = (zone.get("nearbyProjects") or {}).get("result") or []
                for p in nearby:
                    slug = (p.get("slug") or "").strip()
                    if not slug or slug in seen_slugs:
                        continue
                    for_rent = ((p.get("listingCountByPostType") or {}).get("FOR_RENT") or {}).get("listingCount") or 0
                    if for_rent <= 0:
                        continue
                    seen_slugs.add(slug)
                    found.append({
                        "slug": slug,
                        "name": p.get("name") or "",
                        "name_en": p.get("nameEnglish") or "",
                        "distance": p.get("distance") if isinstance(p.get("distance"), (int, float)) else 9999,
                        "for_rent_count": int(for_rent),
                        "from_nearby": True,
                    })

            lst_obj = pp.get("listings") or {}
            pg_obj = lst_obj.get("pagination") or {}
            if isinstance(pg_obj.get("totalPages"), int):
                total_pages = pg_obj["totalPages"]

            raw_items = lst_obj.get("listings") or []
            if page == 1:
                prices, _, _ = parse_propertyhub_monthly_prices(raw_items)
                if len(prices) >= 2:
                    s_prices = sorted(float(p) for p in prices)
                    med = round_to_500(percentile(s_prices, 50))
                    p25 = min(med, round_to_500(percentile(s_prices, 25)))
                    p75 = max(med, round_to_500(percentile(s_prices, 75)))
                    station_summary = {
                        "p25_monthly_thb": p25,
                        "median_monthly_thb": med,
                        "p75_monthly_thb": p75,
                        "sample_count": len(prices),
                        "source": "PropertyHub",
                        "source_url": base_url,
                        "updated_at": today,
                    }

            proj_counts: Counter[str] = Counter()
            proj_meta: dict[str, dict[str, Any]] = {}
            for it in raw_items:
                if not isinstance(it, dict):
                    continue
                pr = it.get("project") or {}
                slug = (pr.get("slug") or "").strip()
                if not slug:
                    continue
                proj_counts[slug] += 1
                if slug not in proj_meta:
                    proj_meta[slug] = {
                        "slug": slug,
                        "name": pr.get("name") or "",
                        "name_en": pr.get("nameEnglish") or "",
                    }
            for slug, cnt in proj_counts.most_common():
                if slug in seen_slugs:
                    continue
                seen_slugs.add(slug)
                found.append({
                    **proj_meta[slug],
                    "distance": 1500 + (page - 1) * 300,
                    "for_rent_count": cnt,
                    "from_nearby": False,
                })
            return kind, base_url, sids, page, found, station_summary, total_pages

        # RentHub apartment station page
        pg_obj = pp.get("pagination") or {}
        if isinstance(pg_obj.get("totalPages"), int):
            total_pages = pg_obj["totalPages"]

        items = pp.get("listings") or []
        seen_slugs = set()
        mids: list[float] = []
        for it in items:
            if not isinstance(it, dict):
                continue
            slug = (it.get("slug") or "").strip()
            rng = parse_renthub_monthly(it.get("price"))
            if not rng:
                continue
            mids.append((rng[0] + rng[1]) / 2.0)
            if not slug or slug in seen_slugs:
                continue
            seen_slugs.add(slug)
            dist = it.get("distance")
            dist_val = float(dist) if isinstance(dist, (int, float)) and dist >= 0 else 9999.0
            found.append({
                "slug": slug,
                "name": it.get("name") or "",
                "min_rent": rng[0],
                "max_rent": rng[1],
                "distance": dist_val,
                "district": it.get("district") or "",
            })

        if page == 1 and len(mids) >= 2:
            mids.sort()
            med = round_to_100(percentile(mids, 50))
            p25 = min(med, round_to_100(percentile(mids, 25)))
            p75 = max(med, round_to_100(percentile(mids, 75)))
            station_summary = {
                "p25_monthly_thb": p25,
                "median_monthly_thb": med,
                "p75_monthly_thb": p75,
                "sample_count": len(mids),
                "source": "RentHub",
                "source_url": base_url,
                "updated_at": today,
            }

        return kind, base_url, sids, page, found, station_summary, total_pages

    def ingest_harvest(kind: str, sids: list[str], found: list[dict[str, Any]], summary: dict[str, Any] | None) -> None:
        if summary:
            for sid in sids:
                portal_stations.setdefault(sid, {})[kind] = summary
        if kind == "condo":
            for item in found:
                slug = item["slug"]
                if slug not in ph_projects or item["distance"] < ph_projects[slug]["distance"]:
                    ph_projects[slug] = item
                for sid in sids:
                    ph_by_station[sid].append(slug)
        else:
            for item in found:
                slug = item["slug"]
                if slug not in rh_apts or item["distance"] < rh_apts[slug]["distance"]:
                    rh_apts[slug] = item
                for sid in sids:
                    rh_by_station[sid].append(slug)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for kind, base_url, sids, page, found, summary, total_pages in pool.map(harvest_station, station_jobs):
            ingest_harvest(kind, sids, found, summary)
            for p in range(2, min(args.pages, total_pages) + 1):
                next_page_jobs.append((kind, base_url, sids, p))

    if next_page_jobs and not fetcher.rate_limited.is_set():
        print(f"Phase 1b: Harvesting {len(next_page_jobs)} additional page-2..{args.pages} station pages...")
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            for kind, _base_url, sids, _page, found, _summary, _tp in pool.map(harvest_station, next_page_jobs):
                ingest_harvest(kind, sids, found, None)

    print(
        f"Phase 1 done in {time.time() - t0:.1f}s: discovered {len(ph_projects)} unique condos "
        f"and {len(rh_apts)} unique apartments (ok={fetcher.ok_count}, err={fetcher.err_count}, rate_limited={fetcher.rate_limited.is_set()})"
    )
    if fetcher.rate_limited.is_set():
        print("Aborting due to rate limit in Phase 1.", file=sys.stderr)
        return 1

    # ------------------------------------------------------------------
    # Phase 2: Match remaining unlinked existing buildings
    # ------------------------------------------------------------------
    enrich_jobs: dict[str, tuple[int, str, str]] = {}
    for idx, row in enumerate(listings):
        if row.get("listing_url"):
            continue
        lat, lng = row["lat"], row["lng"]
        ptype = row.get("property_type")
        t_th, t_en = row.get("title_th") or "", row.get("title_en") or ""

        near_sids = [
            s["id"] for s in stations
            if haversine_m(lat, lng, s["lat"], s["lng"]) <= 2500
        ]
        if row.get("nearest_station_id") and row["nearest_station_id"] not in near_sids:
            near_sids.append(row["nearest_station_id"])

        matched_slug = None
        if ptype == "condo":
            seen = set()
            for sid in near_sids:
                for slug in ph_by_station.get(sid, []):
                    if slug in seen:
                        continue
                    seen.add(slug)
                    pr = ph_projects[slug]
                    if names_match_strict(t_th, t_en, [pr["name"], pr["name_en"]]):
                        matched_slug = slug
                        break
                if matched_slug:
                    break
            if matched_slug:
                url = f"https://propertyhub.in.th/เช่าคอนโด/โครงการ-{matched_slug}"
                if canon_url(url) not in existing_urls and url not in enrich_jobs:
                    enrich_jobs[url] = (idx, "condo", matched_slug)
        elif ptype == "apartment":
            seen = set()
            for sid in near_sids:
                for slug in rh_by_station.get(sid, []):
                    if slug in seen:
                        continue
                    seen.add(slug)
                    ap = rh_apts[slug]
                    if names_match_strict(t_th, t_en, [ap["name"]]):
                        matched_slug = slug
                        break
                if matched_slug:
                    break
            if matched_slug:
                url = f"https://www.renthub.in.th/{matched_slug}"
                if canon_url(url) not in existing_urls and url not in enrich_jobs:
                    enrich_jobs[url] = (idx, "apartment", matched_slug)

    print(f"Phase 2: Found {len(enrich_jobs)} more URL matches for unlinked existing buildings...")

    # ------------------------------------------------------------------
    # Phase 3: Select balanced NEW condo & apartment candidates across ALL 192 stations
    # ------------------------------------------------------------------
    selected_condo_slugs: list[str] = []
    selected_condo_set: set[str] = {slug for _, kind, slug in enrich_jobs.values() if kind == "condo"}
    selected_apt_slugs: list[str] = []
    selected_apt_set: set[str] = {slug for _, kind, slug in enrich_jobs.values() if kind == "apartment"}

    stations_by_condo_need = sorted(stations, key=lambda s: (existing_counts[s["id"]]["condo"], s["id"]))
    stations_by_apt_need = sorted(stations, key=lambda s: (existing_counts[s["id"]]["apartment"], s["id"]))

    for rnd in range(1, 20):
        if len(selected_condo_slugs) >= args.max_new_condos:
            break
        added_this_round = 0
        for s in stations_by_condo_need:
            if len(selected_condo_slugs) >= args.max_new_condos:
                break
            sid = s["id"]
            cur = existing_counts[sid]["condo"]
            quota = 14 if cur < 6 else (10 if cur < 14 else 6)
            if rnd > quota:
                continue
            cands = ph_by_station.get(sid) or []
            ranked = sorted(
                set(cands),
                key=lambda sl: (
                    0 if ph_projects[sl]["from_nearby"] else 1,
                    ph_projects[sl]["distance"],
                    -ph_projects[sl]["for_rent_count"],
                ),
            )
            for slug in ranked:
                if slug in selected_condo_set:
                    continue
                url = f"https://propertyhub.in.th/เช่าคอนโด/โครงการ-{slug}"
                if canon_url(url) in existing_urls:
                    selected_condo_set.add(slug)
                    continue
                selected_condo_set.add(slug)
                selected_condo_slugs.append(slug)
                added_this_round += 1
                break
        if added_this_round == 0:
            break

    for rnd in range(1, 20):
        if len(selected_apt_slugs) >= args.max_new_apts:
            break
        added_this_round = 0
        for s in stations_by_apt_need:
            if len(selected_apt_slugs) >= args.max_new_apts:
                break
            sid = s["id"]
            cur = existing_counts[sid]["apartment"]
            quota = 14 if cur < 6 else (10 if cur < 14 else 6)
            if rnd > quota:
                continue
            cands = rh_by_station.get(sid) or []
            ranked = sorted(set(cands), key=lambda sl: rh_apts[sl]["distance"])
            for slug in ranked:
                if slug in selected_apt_set:
                    continue
                url = f"https://www.renthub.in.th/{slug}"
                if canon_url(url) in existing_urls:
                    selected_apt_set.add(slug)
                    continue
                selected_apt_set.add(slug)
                selected_apt_slugs.append(slug)
                added_this_round += 1
                break
        if added_this_round == 0:
            break

    print(
        f"Phase 3: Fetching {len(enrich_jobs)} enrichment pages + "
        f"{len(selected_condo_slugs)} new condos + {len(selected_apt_slugs)} new apartments..."
    )
    t1 = time.time()

    def fetch_building_detail(job: tuple[str, str, str, int | None]) -> dict[str, Any] | None:
        role, kind, slug, existing_idx = job
        url = (
            f"https://propertyhub.in.th/เช่าคอนโด/โครงการ-{slug}"
            if kind == "condo"
            else f"https://www.renthub.in.th/{slug}"
        )
        pp = fetcher.fetch_next_data(url)
        if not pp:
            return None

        if kind == "condo":
            proj = pp.get("project") or {}
            loc = proj.get("location") or {}
            lat, lng = loc.get("lat"), loc.get("lng")
            try:
                lat_f, lng_f = float(lat), float(lng)
            except (TypeError, ValueError):
                return None
            if not (BKK_LAT_MIN <= lat_f <= BKK_LAT_MAX and BKK_LNG_MIN <= lng_f <= BKK_LNG_MAX):
                return None
            prices, areas, beds = parse_propertyhub_monthly_prices(pp.get("listings"))
            if not prices:
                return None
            s_prices = sorted(float(p) for p in prices)
            med = round_to_500(percentile(s_prices, 50))
            p25 = min(med, round_to_500(percentile(s_prices, 25)))
            p75 = max(med, round_to_500(percentile(s_prices, 75)))
            sqm = round(percentile(sorted(areas), 50), 1) if areas else 30.0
            bed_val = int(round(percentile(sorted(float(b) for b in beds), 50))) if beds else (0 if sqm < 26 else 1)
            name_th = clean_title(proj.get("name") or proj.get("nameEnglish") or "")
            name_en = clean_title(proj.get("nameEnglish") or name_th)
            if not name_th or not name_en:
                return None
            addr = (proj.get("address") or "").strip()
            district = addr.split()[0] if addr else "กรุงเทพมหานคร"
            return {
                "role": role,
                "existing_idx": existing_idx,
                "kind": "condo",
                "url": url,
                "label": "PropertyHub",
                "title_th": name_th,
                "title_en": name_en,
                "district": district,
                "lat": round(lat_f, 6),
                "lng": round(lng_f, 6),
                "rent_min": p25,
                "rent_med": med,
                "rent_max": p75,
                "sample_count": len(prices),
                "room_size_sqm": sqm,
                "bedrooms": bed_val,
                "source": "propertyhub",
            }

        lst = pp.get("listing") or {}
        loc = lst.get("location") or {}
        lat, lng = loc.get("lat"), loc.get("lng")
        try:
            lat_f, lng_f = float(lat), float(lng)
        except (TypeError, ValueError):
            return None
        if not (BKK_LAT_MIN <= lat_f <= BKK_LAT_MAX and BKK_LNG_MIN <= lng_f <= BKK_LNG_MAX):
            return None
        rng = parse_renthub_monthly(lst.get("price"))
        if not rng:
            return None
        mn, mx = rng
        med = round_to_100((mn + mx) / 2.0)
        sizes = []
        for rm in lst.get("rooms") or []:
            if not isinstance(rm, dict):
                continue
            for k in ("minSize", "maxSize"):
                v = rm.get(k)
                if isinstance(v, (int, float)) and 12 <= v <= 150:
                    sizes.append(float(v))
        sqm = round(percentile(sorted(sizes), 50), 1) if sizes else 24.0
        name_th = clean_title(lst.get("name") or "")
        if not name_th:
            return None
        district = (lst.get("district") or "").strip() or "กรุงเทพมหานคร"
        return {
            "role": role,
            "existing_idx": existing_idx,
            "kind": "apartment",
            "url": url,
            "label": "RentHub",
            "title_th": name_th,
            "title_en": name_th,
            "district": district,
            "lat": round(lat_f, 6),
            "lng": round(lng_f, 6),
            "rent_min": mn,
            "rent_med": med,
            "rent_max": mx,
            "sample_count": 1,
            "room_size_sqm": sqm,
            "bedrooms": 0,
            "source": "renthub",
        }

    detail_jobs: list[tuple[str, str, str, int | None]] = []
    for _url, (idx, kind, slug) in enrich_jobs.items():
        detail_jobs.append(("enrich", kind, slug, idx))
    for slug in selected_condo_slugs:
        detail_jobs.append(("new", "condo", slug, None))
    for slug in selected_apt_slugs:
        detail_jobs.append(("new", "apartment", slug, None))

    enriched_count = 0
    new_details: list[dict[str, Any]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for res in pool.map(fetch_building_detail, detail_jobs):
            if not res:
                continue
            if res["role"] == "enrich":
                idx = res["existing_idx"]
                assert idx is not None
                orig = listings[idx]
                dist_m = haversine_m(orig["lat"], orig["lng"], res["lat"], res["lng"])
                if dist_m <= 800.0:
                    orig["listing_url"] = res["url"]
                    orig["listing_url_label"] = res["label"]
                    existing_urls.add(canon_url(res["url"]))
                    portal_buildings[orig["id"]] = {
                        "min_rent_thb": res["rent_min"],
                        "median_rent_thb": res["rent_med"],
                        "max_rent_thb": res["rent_max"],
                        "sample_count": res["sample_count"],
                        "source": res["label"],
                        "source_url": res["url"],
                        "match_type": "direct_url",
                        "updated_at": today,
                    }
                    enriched_count += 1
            else:
                new_details.append(res)

    print(
        f"Phase 3 done in {time.time() - t1:.1f}s: enriched {enriched_count} existing buildings, "
        f"fetched {len(new_details)} valid new building details (rate_limited={fetcher.rate_limited.is_set()})"
    )

    def is_duplicate(cand: dict[str, Any], pool_list: list[dict[str, Any]]) -> bool:
        c_url = canon_url(cand["url"])
        if c_url in existing_urls:
            return True
        clat, clng = cand["lat"], cand["lng"]
        ctype = cand["kind"]
        for ex in pool_list:
            if ex.get("property_type") != ctype:
                continue
            d = haversine_m(clat, clng, ex["lat"], ex["lng"])
            if d < 45.0:
                return True
            if d <= 650.0 and names_match_strict(
                cand["title_th"], cand["title_en"], [ex.get("title_th") or "", ex.get("title_en") or ""]
            ):
                return True
        return False

    max_id_num = max(
        int(m.group(1))
        for l in listings
        if (m := re.match(r"^LST_(\d+)$", l["id"]))
    )

    accepted_new: list[dict[str, Any]] = []
    skipped_far = 0
    skipped_dup = 0
    for cand in new_details:
        nearest_st = min(stations, key=lambda s: haversine_m(cand["lat"], cand["lng"], s["lat"], s["lng"]))
        nearest_straight = haversine_m(cand["lat"], cand["lng"], nearest_st["lat"], nearest_st["lng"])
        if nearest_straight > 2200.0:
            skipped_far += 1
            continue
        if is_duplicate(cand, listings) or is_duplicate(cand, accepted_new):
            skipped_dup += 1
            continue

        max_id_num += 1
        new_id = f"LST_{max_id_num:04d}"
        est_walk = max(30, int(round(nearest_straight * BANGKOK_DETOUR_FACTOR)))
        rec = {
            "id": new_id,
            "osm_id": f"{cand['source']}/{new_id}",
            "title_th": cand["title_th"],
            "title_en": cand["title_en"],
            "property_type": cand["kind"],
            "district": cand["district"],
            "monthly_rent_thb": cand["rent_med"],
            "estimated_rent_min_thb": cand["rent_min"],
            "estimated_rent_max_thb": cand["rent_max"],
            "price_source": cand["label"],
            "room_size_sqm": cand["room_size_sqm"],
            "bedrooms": cand["bedrooms"],
            "lat": cand["lat"],
            "lng": cand["lng"],
            "nearest_station_id": nearest_st["id"],
            "walk_to_station_m": est_walk,
            "source": cand["source"],
            "listing_url": cand["url"],
            "listing_url_label": cand["label"],
        }
        portal_buildings[new_id] = {
            "min_rent_thb": cand["rent_min"],
            "median_rent_thb": cand["rent_med"],
            "max_rent_thb": cand["rent_max"],
            "sample_count": cand["sample_count"],
            "source": cand["label"],
            "source_url": cand["url"],
            "match_type": "direct_url",
            "updated_at": today,
        }
        existing_urls.add(canon_url(cand["url"]))
        accepted_new.append(rec)

    print(
        f"Deduplication complete: accepted +{len(accepted_new)} new real buildings "
        f"(condos={sum(1 for x in accepted_new if x['property_type']=='condo')}, "
        f"apartments={sum(1 for x in accepted_new if x['property_type']=='apartment')}; "
        f"skipped_dup={skipped_dup}, skipped_far={skipped_far})"
    )

    # ------------------------------------------------------------------
    # Phase 4: Compute REAL OSRM street walking distances in compact spatial batches
    # ------------------------------------------------------------------
    print(f"Phase 4: Computing OSRM foot distances for {len(accepted_new)} new buildings (workers={args.osrm_workers})...")
    t2 = time.time()

    # Sort spatially so each batch of up to 24 buildings shares compact nearby stations (<= 65 total coords)
    sorted_new = sorted(accepted_new, key=lambda r: (round(r["lat"] * 30), r["lng"]))
    osrm_jobs: list[tuple[list[dict[str, Any]], dict[str, list[tuple[str, float]]], list[str]]] = []
    cur_chunk: list[dict[str, Any]] = []
    cur_sids: set[str] = set()
    cur_near: dict[str, list[tuple[str, float]]] = {}

    for rec in sorted_new:
        near = []
        for s in stations:
            d = haversine_m(rec["lat"], rec["lng"], s["lat"], s["lng"])
            if d <= 2200.0:
                near.append((s["id"], d))
        near.sort(key=lambda x: x[1])
        if not near:
            s0 = st_by_id[rec["nearest_station_id"]]
            near = [(s0["id"], haversine_m(rec["lat"], rec["lng"], s0["lat"], s0["lng"]))]
        near = near[:5]
        nsids = {nsid for nsid, _ in near}

        if cur_chunk and (len(cur_chunk) >= 24 or len(cur_chunk) + 1 + len(cur_sids | nsids) > 65):
            osrm_jobs.append((cur_chunk, cur_near, sorted(cur_sids)))
            cur_chunk, cur_sids, cur_near = [], set(), {}
        cur_chunk.append(rec)
        cur_sids |= nsids
        cur_near[rec["id"]] = near
    if cur_chunk:
        osrm_jobs.append((cur_chunk, cur_near, sorted(cur_sids)))

    def process_osrm_batch(
        job: tuple[list[dict[str, Any]], dict[str, list[tuple[str, float]]], list[str]]
    ) -> tuple[list[dict[str, Any]], int, int]:
        chunk, per_building_sids, dest_sids = job
        src_coords = [(r["lat"], r["lng"]) for r in chunk]
        dest_coords = [(st_by_id[ds]["lat"], st_by_id[ds]["lng"]) for ds in dest_sids]
        dest_idx_map = {ds: j for j, ds in enumerate(dest_sids)}

        time.sleep(0.55)
        matrix = fetch_osrm_table(src_coords, dest_coords)

        batch_links: list[dict[str, Any]] = []
        ok_cnt = 0
        fb_cnt = 0
        for i, rec in enumerate(chunk):
            near = per_building_sids[rec["id"]]
            built_links: list[dict[str, Any]] = []
            for rank, (nsid, straight_m) in enumerate(near):
                dist_val = None
                if matrix and i < len(matrix):
                    j = dest_idx_map[nsid]
                    if j < len(matrix[i]) and matrix[i][j] is not None:
                        dist_val = float(matrix[i][j])

                if dist_val is not None and dist_val >= 0:
                    walk_m = max(15, int(round(dist_val)))
                    if walk_m <= 2900 or rank == 0:
                        built_links.append({
                            "listing_id": rec["id"],
                            "station_id": nsid,
                            "walk_distance_m": walk_m,
                            "walk_minutes": max(1, math.ceil(walk_m / 80.0)),
                            "straight_line_m": int(round(straight_m)),
                            "distance_source": "osrm_foot",
                        })
                        ok_cnt += 1
                else:
                    walk_m = max(30, int(round(straight_m * BANGKOK_DETOUR_FACTOR)))
                    if walk_m <= 2500 or rank == 0:
                        built_links.append({
                            "listing_id": rec["id"],
                            "station_id": nsid,
                            "walk_distance_m": walk_m,
                            "walk_minutes": max(1, math.ceil(walk_m / 80.0)),
                            "straight_line_m": int(round(straight_m)),
                            "distance_source": "estimated_detour",
                        })
                        fb_cnt += 1

            if built_links:
                built_links.sort(key=lambda x: x["walk_distance_m"])
                rec["nearest_station_id"] = built_links[0]["station_id"]
                rec["walk_to_station_m"] = built_links[0]["walk_distance_m"]
                batch_links.extend(built_links)
        return batch_links, ok_cnt, fb_cnt

    new_access_rows: list[dict[str, Any]] = []
    osrm_ok_links = 0
    fallback_links = 0
    completed_batches = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.osrm_workers) as pool:
        for batch_links, ok_cnt, fb_cnt in pool.map(process_osrm_batch, osrm_jobs):
            new_access_rows.extend(batch_links)
            osrm_ok_links += ok_cnt
            fallback_links += fb_cnt
            completed_batches += 1
            if completed_batches % 25 == 0 or completed_batches == len(osrm_jobs):
                print(
                    f"  OSRM progress: {completed_batches}/{len(osrm_jobs)} batches "
                    f"(osrm_foot={osrm_ok_links}, fallback={fallback_links}, elapsed={time.time()-t2:.1f}s)"
                )

    print(
        f"Phase 4 done in {time.time() - t2:.1f}s: added {len(new_access_rows)} station access links "
        f"(osrm_foot={osrm_ok_links}, estimated_detour={fallback_links})"
    )

    # Save listings.json, listing_station_access.json, and updated portal_prices.json
    merged_listings = listings + accepted_new
    seen_pairs = {(r["listing_id"], r["station_id"]) for r in access_rows}
    for r in new_access_rows:
        pair = (r["listing_id"], r["station_id"])
        if pair not in seen_pairs:
            seen_pairs.add(pair)
            access_rows.append(r)

    args.listings.write_text(
        json.dumps(merged_listings, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    args.access.write_text(
        json.dumps(access_rows, separators=(",", ":"), ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    condo_st_count = sum(1 for v in portal_stations.values() if "condo" in v)
    apt_st_count = sum(1 for v in portal_stations.values() if "apartment" in v)
    direct_count = sum(1 for v in portal_buildings.values() if v.get("match_type") == "direct_url")
    name_count = sum(1 for v in portal_buildings.values() if v.get("match_type") != "direct_url")
    portal_payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "updated_date": today,
            "sources": ["RentHub.in.th", "PropertyHub.in.th"],
            "total_listings": len(merged_listings),
            "priced_buildings": len(portal_buildings),
            "direct_url_buildings": direct_count,
            "name_matched_buildings": name_count,
            "priced_stations_total": len(portal_stations),
            "priced_stations_condo": condo_st_count,
            "priced_stations_apartment": apt_st_count,
            "rate_limited": fetcher.rate_limited.is_set(),
        },
        "buildings": dict(sorted(portal_buildings.items())),
        "stations": dict(sorted(portal_stations.items())),
    }
    args.portal_prices.write_text(
        json.dumps(portal_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print(
        f"\nSaved {args.listings} ({len(listings)} -> {len(merged_listings)} listings, "
        f"direct URLs: {sum(1 for l in merged_listings if l.get('listing_url'))})"
    )
    print(f"Saved {args.access} ({len(access_rows)} total walking links)")
    print(
        f"Saved {args.portal_prices} ({len(portal_buildings)} priced buildings, "
        f"{len(portal_stations)} stations: condo={condo_st_count}, apartment={apt_st_count})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
