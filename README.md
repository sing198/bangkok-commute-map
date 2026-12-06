# Bangkok Commute Map

> ค้นหาและเปรียบเทียบทำเลคอนโด/อพาร์ตเมนต์ในกรุงเทพฯ และปริมณฑล ตาม **“เวลาเดินทางจริงด้วย BTS/MRT/ARL/SRT สายสีแดง”** และ **“ค่าครองชีพรวมจริงต่อเดือน (ค่าเช่าจริง + ค่าเดินทางจริง)”**

![Go](https://img.shields.io/badge/Go-1.25-00ADD8?logo=go&logoColor=white)
![PostgreSQL PostGIS](https://img.shields.io/badge/PostgreSQL_16-PostGIS_3.4-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Upstash_Redis-REST_%2F_Redis_7-DC382D?logo=redis&logoColor=white)
![React TypeScript](https://img.shields.io/badge/React_19-TypeScript_+_Tailwind-61DAFB?logo=react&logoColor=black)

**Live Demo:** https://bangkok-commute-map.vercel.app/ · **25s Demo Video:** [`docs/bangkok-commute-map-demo.mp4`](docs/bangkok-commute-map-demo.mp4) · **Case Study:** [`docs/PORTFOLIO_CASE_STUDY.md`](docs/PORTFOLIO_CASE_STUDY.md)

---

## Why This Project?

การค้นหาที่พักในกรุงเทพฯ แบบรัศมีวงกลม (Straight-line radius) ไม่ตรงกับความจริง เพราะเวลาและค่าใช้จ่ายขึ้นอยู่กับ **โครงข่ายรถไฟฟ้าทุกสาย (BTS / MRT / ARL / SRT)**, **จุดเปลี่ยนสาย**, **กฎค่าโดยสารแยกค่าย + ส่วนต่อขยาย**, **ระยะเดินตามซอยจริง vs วินมอเตอร์ไซค์** และ **ราคาเช่าจริงของแต่ละตึก**

**Bangkok Commute Map** แก้ปัญหานี้ด้วยการผสาน **PostGIS Spatial Indexing**, **Precomputed OSRM Street Walking**, **In-Memory Transit Graph (Dijkstra ใน Go)**, **Monthly Thai Portal Rental Sync (RentHub + PropertyHub)** และ **Redis Caching** เพื่อแสดงโซนเวลาเดินทางจริงและเปรียบเทียบ **True Monthly Cost** ของ 2–3 ทำเลข้างกันได้ทันที

---

## System Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + Leaflet UI"] -->|REST API| API["Go / Gin API Server"]
    API -->|"Coordinate-quantized cache (X-Cache: HIT/MISS)"| REDIS["Upstash Redis / Redis 7"]
    API -->|"Spatial KNN (<->) & OSRM Access Join"| PG["PostgreSQL 16 + PostGIS"]
    API -->|"Dijkstra shortest path & Thai fare rules"| GRAPH["In-Memory Transit Graph (Go)"]
    SYNC["Monthly Portal Sync (RentHub + PropertyHub)"] -->|"Embedded portal_prices.json"| API
    ETL["Go Seed CLI (cmd/seed)"] -->|"Validate + Idempotent Upsert"| PG
    PG -->|"Load 192 stations & 404 directed edges on startup"| GRAPH
```

---

## Core Engineering Highlights

### 1. PostGIS Spatial Queries (`GEOGRAPHY(Point, 4326)` + `GIST`) & Real OSRM Walking Distances
- **KNN Index-Assisted Nearest Stations** (`ORDER BY location <-> ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography LIMIT 4`) สำหรับหาสถานีรถไฟฟ้าใกล้ออฟฟิศ 4 แห่งแรก พร้อมคูณค่า detour ถนนจริงของ กทม. (`1.40×` วัดจากค่ามัธยฐาน OSRM 3,800+ เส้นทาง)
- **Precomputed Real Street Walking (`listing_station_access`)** คำนวณระยะเดินตามถนนและซอยจริงด้วย **OSRM (`foot.lua`)** ครบ **11,103 คู่เส้นทางเดิน** (`osrm_foot` 10,964 เส้นทาง) รอบ **3,001 คอนโดและอพาร์ตเมนต์จริง** (คอนโด 1,399 แห่ง / อพาร์ตเมนต์ 1,602 แห่ง) ครอบคลุม **191/192 สถานี** (เหลือเฉพาะ ARL สุวรรณภูมิในสนามบิน)
- **Direct Same-Station Routing**: เมื่อที่พักและออฟฟิศใช้สถานีใกล้สุดเดียวกัน (0 สถานีรถไฟฟ้า) ระบบคำนวณระยะตรงประตูถึงประตูแทนการเดินย้อนเข้า-ออกสถานี

### 2. Full Greater Bangkok Transit Graph & Official 2026 Fare Engine (`backend/internal/transit`)
- **192 สถานี / 404 directed edges / 65 อัตราค่าโดยสาร** ครอบคลุมรถไฟฟ้าทุกสายที่เปิดให้บริการใน กทม.และปริมณฑล (7 ผู้ให้บริการ / 11 เส้นทาง): **BTS สุขุมวิท & สีลม (รวมส่วนต่อขยายคูคต–เคหะฯ)**, **BTS สายสีทอง**, **MRT น้ำเงิน (ครบลูปท่าพระ–หลักสอง) & ม่วง**, **MRT สายสีเหลือง**, **MRT สายสีชมพู (+ อิมแพ็ค เมืองทองธานี)**, **ARL** และ **SRT สายสีแดงเข้ม/อ่อน**
- **Transfer Penalty**: เปลี่ยนสายในระบบเดียวกัน (สยาม / เตาปูน / เมืองทองธานี / กรุงเทพอภิวัฒน์) `+3 นาที` ตั๋วใบเดียว • เปลี่ยนข้ามระบบ `+4–7 นาที` และคิดค่าโดยสารแยกค่ายตามจริง
- **BTS Extension Rules**: ส่วนต่อขยาย `+15 บาท` (สูงสุด `62 บาท`) และนั่งเฉพาะส่วนต่อขยาย `15 บาท`
- **Access / Feeder Mode**: เดิน `80 ม./นาที` ภายในระยะที่ตั้งไว้ และสลับเป็นวินมอเตอร์ไซค์ (`300 ม./นาที` + `15–25 บาท/เที่ยว`) อัตโนมัติเมื่อเกินระยะ
- **Station Search & Color-Coded Line Highlights**: ค้นหาจุดหมายผ่านสถานีรถไฟฟ้าครบ 192 แห่งทันที (ชื่อไทย/อังกฤษ/รหัสสถานี/สีสาย) พร้อมแถบไฮไลท์เส้นทางรถไฟฟ้าแยกสีทางการ (**เขียวอ่อน / เขียวเข้ม / ทอง / แดงเข้ม / แดงอ่อน / น้ำเงิน / ม่วง / เหลือง / ชมพู / ARL**), ตัวกรอง **คอนโด / อพาร์ตเมนต์**, **งบค่าเช่าสูงสุด** และเรียงลำดับตาม **รวมค่าเช่า+เดินทางถูกสุด**

### 3. Honest Real-Market Rental Pricing (Zero Guessed Rents)
ระบบ **ไม่แสดงราคาเดาจากโซน OSM** แต่จัดลำดับความน่าเชื่อถือของราคาเช่าจริง 4 ชั้น (`backend/internal/commute/service.go` & `benchmarks.go`):
1. **ยืนยันโดยผู้เช่าจริง (`verified`)**: เปิดให้ผู้ใช้ส่งราคาเช่าจริงพร้อม `source_url` ผ่าน `POST /api/listings/:id/price-reports` พร้อมระบบกันสแปม (salted SHA-256 IP-hash rate limit 10 ครั้ง/ชม. และไม่ซ้ำตึกเดิมใน 30 วัน), outlier flagging (`<0.25×` หรือ `>4.0×` ของค่ามัธยฐานเมื่อมี ≥3 รายงาน), คำนวณค่ามัธยฐานสด และล้าง Redis cache อัตโนมัติ
2. **ราคาจริงรายตึกจากตลาดไทย (`portal_building`)**: ซิงค์ราคาเช่ารายเดือนจริง (min / median / max) จาก **RentHub** (อพาร์ตเมนต์/แมนชั่น) และ **PropertyHub** (คอนโด) ฝังใน `backend/data/portal_prices.json` ครอบคลุม **2,310/3,001 ตึก (77%)** (2,299 ลิงก์หน้าตึกตรง + 11 ตึกที่ชื่อตรงกันในสถานีเดียวกัน อัปเดตอัตโนมัติทุกวันที่ 1 ของเดือนผ่าน GitHub Actions)
3. **ช่วงราคาจริงรายสถานีแบบแยกประเภท (`station_rent_benchmark`)**: ค่า P25 / Median / P75 ครอบคลุม **190/192 สถานี (99%)** โดยแยกประเภทชัดเจน (**คอนโด** ใช้เฉพาะข้อมูล PropertyHub 178 สถานี / **อพาร์ตเมนต์** ใช้เฉพาะข้อมูล RentHub 189 สถานี ไม่ปนหอพักกับคอนโด)
4. **1-Click Real Price Links + Interactive Compare Calculator + Offline Pipelines**: ปุ่มเปิดหน้าประกาศเช่าจริง (2,323 ตึกมีลิงก์ตรงไปยัง PropertyHub / RentHub / เว็บโครงการ พร้อม DDproperty fallback) ช่องกรอกราคาเช่าเองในหน้า Compare เพื่อคำนวณ True Monthly Cost สดทันที และรองรับขยายฐานอาคาร (`make expand-buildings`) หรือนำเข้า HAR (`make update-prices`), Kaggle CSV (`make update-kaggle-prices`) และ Inside Airbnb CC0 (`make sync-airbnb`)

### 4. True Monthly Cost Formula
$$\text{TrueMonthlyCost} = \text{MonthlyRent} + (\text{OneWayFare} + \text{OneWayFeeder}) \times 2 \times \text{Workdays}$$
$$\text{MonthlyCommuteHours} = \frac{\text{OneWayMinutes} \times 2 \times \text{Workdays}}{60}$$

ตั้งงบรวมต่อเดือนจากค่าเช่าที่ผู้เช่ายืนยันหรือราคากลางรายตึก บวกค่าเดินทางตามจำนวนวันเข้าออฟฟิศ ตัวกรองงบรวมใช้กับที่พักที่มีข้อมูลค่าเช่ารายตึก และค่ารวมจากราคากลางจะแสดงเป็นค่าประมาณ

ผลค้นหาและหน้าเปรียบเทียบแสดงช่วงยอดรวมจากราคาอ้างอิงรายตึก ใช้ปุ่มแชร์ลิงก์เพื่อเปิดค้างไว้พร้อมจุดหมาย ตัวกรอง และรายการที่เลือกเทียบ การค้นหาครั้งล่าสุดบันทึกไว้ในเบราว์เซอร์สำหรับเปิดดูต่อ

### 5. Upstash Redis Caching + Observability
- **Coordinate Quantization**: ปัดพิกัดหมุดออฟฟิศเป็นทศนิยม 3 ตำแหน่ง (~100 ม.) เพื่อให้จุดใกล้กันแชร์แคชได้ (TTL 15 นาที) พร้อมปักหมุด Vercel Services `sin1` (สิงคโปร์) คู่กับ Supabase PostGIS & Upstash Redis
- **Visible Proof**: แนบ HTTP headers `X-Cache: HIT|MISS` และ `X-Query-Time-Ms` แสดงผลสดใน UI
- **Graceful Degradation**: หาก Redis ไม่พร้อมใช้งาน API ยังทำงานต่อผ่าน PostGIS ได้โดยไม่ล่ม

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | เช็กสถานะ API, PostGIS version และ Redis |
| `GET` | `/api/presets` | รายชื่อออฟฟิศยอดฮิต 6 ย่าน (อโศก, สยาม, สีลม, พระราม 9, อารีย์, วัน แบงค็อก) |
| `GET` | `/api/transit/network` | ข้อมูลโครงข่ายรถไฟฟ้าครบ 192 สถานี และเส้นเชื่อมแยกสาย สำหรับค้นหาสถานีและไฮไลท์สีเส้นทางบนแผนที่ |
| `GET` | `/api/commute/search` | ค้นหาสถานีที่ถึงทันเวลาและที่พักเรียงตาม `time`, `commute_cost` หรือ `true_cost` พร้อมตัวกรองงบและประเภทที่พัก (`X-Cache` + `X-Query-Time-Ms`) |
| `POST` | `/api/commute/compare` | เปรียบเทียบ 2–3 ที่พักข้างกัน พร้อมสรุปส่วนต่างค่าเดินทาง ค่าครองชีพรวม และชั่วโมงเดินทางต่อเดือน |
| `GET` | `/api/listings/:id/price-reports` | ดูรายงานราคาเช่าจริงจากผู้ใช้และค่ามัธยฐานของที่พักนั้น |
| `POST` | `/api/listings/:id/price-reports` | ส่งรายงานราคาเช่าจริงพร้อมลิงก์อ้างอิง (rate limit ต่อ IP-hash + outlier detection + ล้างแคชอัตโนมัติ) |

ตัวกรอง `max_total_budget` (บาท/เดือน), `max_rent`, `property_type` (`condo` หรือ `apartment`) และ `origin_lines` (รหัสสายรถไฟฟ้าฝั่งที่พักคั่นด้วยจุลภาค เช่น `BTS_SUK,MRT_BL`) ทำงานก่อนจำกัดผลลัพธ์ ใช้ร่วมกับ `max_commute_budget` และ `verified_only` ได้ ฟิลด์ `monthly_total_thb` แสดงค่าเช่าบวกค่าเดินทางเมื่อมีราคาเช่ารายตึก

พารามิเตอร์ `q` ค้นชื่อที่พัก สถานีต้นทาง หรือเขตจากผลที่ตรงเงื่อนไขก่อนจำกัดจำนวนรายการ หน้า Compare ส่ง `route_selections` พร้อม `listing_id`, `origin_station_id` และ `dest_station_id` เพื่อคำนวณเวลาและค่าเดินทางตามเส้นทางที่เลือกไว้

---

## Local Development

### Prerequisites
- Docker Desktop (PostGIS 16 + Redis 7)
- Go 1.25+
- Node.js 22+
- Python 3.12+ (optional — สำหรับรันสคริปต์ซิงค์ราคาเช่ารายเดือน)

### Run Locally
```bash
# 1. Start PostGIS + Redis
docker compose up -d

# 2. Run SQL migrations & idempotent data seed
#    (192 stations, 404 directed edges, 65 fare rules, 3,001 listings, 11,103 OSRM routes)
make seed

# 3. Start Go/Gin API server (port 8081 matches Vite dev proxy default)
API_PORT=8081 make api

# 4. In another terminal, start React + Leaflet frontend
cd frontend && npm install && npm run dev
```
Open **http://localhost:5173**

### Run Full Stack in Docker
```bash
docker compose --profile full up -d --build
```
Open **http://localhost:3000**

---

## Monthly Rental Data Sync

GitHub Actions ([.github/workflows/update-rent-benchmarks.yml](.github/workflows/update-rent-benchmarks.yml)) รันอัตโนมัติทุกวันที่ 1 ของเดือน เวลา 09:00 น. (เวลาไทย) เพื่ออัปเดตราคาจริงใน `backend/data/portal_prices.json` หรือรันเองได้ทันที:

```bash
# ซิงค์ราคาจริงรายตึก + รายสถานีแยกคอนโด/อพาร์ตเมนต์ จาก RentHub & PropertyHub + รัน Go tests
make sync-portal-prices

# ขยายฐานข้อมูลอาคารจริงใหม่รอบ 192 สถานี + คำนวณระยะเดิน OSRM + ซิงค์ราคา (optional)
make expand-buildings

# ซิงค์ข้อมูลอ้างอิง CC0 Open Data จาก Inside Airbnb Bangkok (optional)
make sync-airbnb

# นำเข้าสถิติราคาจากไฟล์ HAR หรือ Kaggle CSV แบบ offline (optional)
make preview-prices        # หรือ make update-prices
make import-kaggle         # หรือ make update-kaggle-prices
```

---

## Testing & CI

```bash
# Run all Go unit + HTTP + PostGIS/Redis integration tests
cd backend && REQUIRE_DB_TESTS=1 go test -v -race -count=1 ./...

# Verify frontend TypeScript & Vite production build
cd frontend && npm run build
```

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs automatically on every push/PR with real `postgis/postgis:16-3.4` and `redis:7-alpine` service containers, verifies seed idempotency twice, executes `go test -race ./...`, and builds the frontend.

---

## Cloud Deployment (Free Tier Ready)

1. **PostgreSQL + PostGIS**: Create a free database on [Supabase](https://supabase.com) or [Neon](https://neon.tech) and copy `DATABASE_URL`.
2. **Redis (Optional)**: Create a free Redis instance on [Upstash](https://upstash.com) and copy `REDIS_URL` (`rediss://...`).
3. **All-in-One on Vercel Services (Recommended — `vercel.json`)**: Deploy the repo directly to [Vercel](https://vercel.com) using `vercel.json`, which co-locates both the Vite frontend and Go/Gin API in Singapore (`sin1`) beside Supabase & Upstash (`SEED_ON_START=true` seeds PostGIS automatically on boot with advisory locking).
4. **Alternative Split Deploy (Render + Vercel)**: Deploy `backend/` on [Render](https://render.com) via `render.yaml` and `frontend/` on [Vercel](https://vercel.com) with `VITE_API_BASE_URL=https://<your-render-service>.onrender.com` and matching `CORS_ALLOW_ORIGIN`.
