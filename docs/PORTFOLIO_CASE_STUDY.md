# Portfolio Case Study Draft — Bangkok Commute Map

พร้อมนำไปใส่ใน `projectDetails.js` ของ `portfolio-git` ได้ทันที

---

## Project Card / Case Study Content

- **Title:** Bangkok Commute Map — True-Cost Transit Apartment Finder
- **Tech Stack:** Go 1.25 (Gin), PostgreSQL 16 + PostGIS, Upstash Redis / Redis 7, React 19, TypeScript, Tailwind CSS, Leaflet, OSRM, Python, Docker, Vercel Services (`sin1`), GitHub Actions
- **Challenge:**
  การค้นหาที่พักในกรุงเทพฯ ด้วยรัศมีวงกลม (Straight-line distance) ไม่สะท้อนเวลาและค่าใช้จ่ายจริง เพราะการเดินทางขึ้นอยู่กับโครงข่ายรถไฟฟ้าทุกสาย (BTS / MRT / ARL / SRT สายสีแดง), จุดเปลี่ยนสาย, ค่าโดยสารแยกค่าย + ส่วนต่อขยาย, ระยะเดินตามซอยจริง และราคาเช่าจริงของแต่ละตึก ทำให้ผู้เช่ามักเลือกห้องที่ค่าเช่าถูกกว่าแต่เสียค่าเดินทางและเวลาชีวิตต่อเดือนมากกว่า
- **Key Engineering Decisions:**
  1. **PostGIS Spatial Indexing (`GEOGRAPHY` + `GIST`) + OSRM Real Walking + In-Memory Transit Graph (Go):** ใช้ PostGIS KNN (`<->`) หาสถานีใกล้ออฟฟิศ 4 แห่งแรก พร้อมคูณค่า detour ถนนจริงของ กทม. (`1.40×`) จับคู่กับระยะเดินตามถนนและซอยจริงจาก **OSRM 11,103 เส้นทาง** รอบ **3,001 คอนโดและอพาร์ตเมนต์จริง** (คอนโด 1,399 / อพาร์ตเมนต์ 1,602 ครอบคลุม 191/192 สถานี) ผสานกับ Dijkstra ใน Go บนโครงข่าย **192 สถานี / 404 directed edges / 65 อัตราค่าโดยสาร** ครบทุกสายใน กทม.และปริมณฑล (BTS สุขุมวิท-สีลม-ทอง, MRT น้ำเงิน-ม่วง-เหลือง-ชมพู+อิมแพ็ค, ARL, SRT สายสีแดง) คิดเวลาเปลี่ยนสายในค่าย (`+3 นาที`), ข้ามค่าย (`+4–7 นาที` แยกค่าโดยสาร), ส่วนต่อขยาย BTS (`+15฿`, cap `62฿`), direct same-station routing และสลับเป็นวินมอเตอร์ไซค์อัตโนมัติ
  2. **Honest Real-Market Rental Pipeline & Interactive True Monthly Cost Trade-off:** ไม่แสดงราคาเดาจากโซน OSM แต่ซิงค์ราคาเช่าจริงรายเดือนอัตโนมัติผ่าน GitHub Actions จาก **RentHub & PropertyHub** (**2,310/3,001 ตึกตรง** + **190/192 สถานี** แยกประเภทคอนโด/อพาร์ตเมนต์ชัดเจน) เสริมด้วยระบบ **Crowdsourced Tenant Price Reports** (salted IP-hash rate limit, outlier detection, median สด), ค้นหาผ่านสถานีรถไฟฟ้าพร้อมไฮไลท์สีเส้นทางแต่ละสายบนแผนที่ และหน้าเปรียบเทียบ 2–3 ทำเลข้างกันทั้งแบบเต็มเดือน 22 วัน / 16 วัน / Hybrid 12 วัน พร้อมช่องกรอกราคาเช่าเองและปุ่มเปิดหน้าประกาศจริงใน 1 คลิก (2,323 ลิงก์หน้าตึกตรง)
  3. **Upstash Redis Coordinate-Quantized Caching + Region Co-location (`sin1`) & Graceful Degradation:** ปัดพิกัดออฟฟิศ ~100 เมตรเพื่อแชร์แคช ปักหมุด Vercel Services (`sin1` สิงคโปร์) คู่กับ Supabase PostGIS และ Upstash Redis ลด latency เหลือ ~11–25 ms เมื่อ `X-Cache: HIT` พร้อมแสดง `X-Cache` และ `X-Query-Time-Ms` สดบน UI และทำงานต่อผ่าน PostGIS ได้แม้ Redis ล่ม
- **Verifiable Evidence:**
  - GitHub Actions CI รัน Unit Tests สูตรค่าโดยสาร/เส้นทาง + Integration Tests บน `postgis/postgis:16-3.4` และ `redis:7-alpine` จริง พร้อม `-race` และตรวจสอบความ idempotent ของ Seed CLI รวมถึง workflow ซิงค์ราคาเช่ารายเดือนอัตโนมัติ
  - โค้ดตัวอย่างที่ชี้ให้ดูได้ตรงๆ:
    - Dijkstra + Thai 2026 Fare Rules (192 stations): `backend/internal/transit/graph.go`
    - PostGIS KNN & OSRM Access Queries: `backend/internal/commute/repository.go`
    - Redis Quantization Cache & 4-Tier Honest Pricing: `backend/internal/commute/service.go` & `backend/internal/commute/benchmarks.go`
    - Crowdsourced Price Reports (IP-hash Rate Limit + Outlier Detection): `backend/internal/commute/reports.go`
    - Monthly RentHub + PropertyHub Sync Pipeline: `scripts/sync_thai_portal_prices.py` & `.github/workflows/update-rent-benchmarks.yml`

---

## สคริปต์อัดคลิปเดโม 25 วินาที (สำหรับแปะหน้า Portfolio / LinkedIn)

1. **[0:00–0:05]** เปิดหน้าเว็บ (โหลดโซน **อโศก** ขึ้นทันที) → ชี้วงสีเขียว/เหลือง/ส้มรอบสถานีรถไฟฟ้าทุกสาย (BTS/MRT/ARL/SRT) และราคาเช่าจริงจาก RentHub/PropertyHub บนการ์ดที่พัก
2. **[0:05–0:10]** พิมพ์ค้นหาตึกออฟฟิศ (เช่น **G Tower พระราม 9**) หรือกดสลับ Preset / ลากหมุด **“งาน”** บนแผนที่ → ให้เห็นป้าย `Redis Cache: MISS → HIT` พร้อม latency หลัก ms
3. **[0:10–0:15]** คลิกการ์ดที่พัก 1 แห่งให้เส้นทางรถไฟฟ้าและระยะเดินถนนจริงขึ้นบนแผนที่ พร้อมปรับวันทำงานจาก `เต็มเดือน 22 วัน` เป็น `Hybrid 12 วัน` เพื่อโชว์ค่าเดินทางและ True Monthly Cost เปลี่ยนทันที
4. **[0:15–0:25]** กด **“เทียบทำเล”** 3 แห่ง (เช่น ใกล้ CBD vs อ่อนนุช vs ส่วนต่อขยาย) แล้วเปิด Modal เปรียบเทียบให้เห็นกราฟ **ค่าเช่าจริง + ค่าเดินทาง/เดือน**, ปุ่มเปิดหน้าประกาศจริง 1 คลิก และ **ชั่วโมงเดินทางที่ประหยัดได้**
