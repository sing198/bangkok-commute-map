# LinkedIn Post Draft — Bangkok Commute Map

> แนบคลิปวิดีโอเดโม 25 วินาทีพร้อมโพสต์ได้เลยจากไฟล์: `docs/bangkok-commute-map-demo.mp4`

## Version 1: ภาษาไทย (แนะนำสำหรับโพสต์หางาน / โชว์ผลงานสาย Dev ในไทย)

เคยไหมครับ? หาหอ/คอนโดในกรุงเทพฯ ที่ค่าเช่าถูกกว่าหลายพันบาท แต่พออยู่จริงกลับเสียค่ารถไฟฟ้าไป-กลับ + ค่าวินมอเตอร์ไซค์เพิ่มเกือบสองพัน แถมเสียเวลาชีวิตบนรถไฟฟ้าเพิ่มอีกหลายสิบชั่วโมงต่อเดือน

ผมเลยสร้างโปรเจกต์ **Bangkok Commute Map** เว็บช่วยค้นหาและเปรียบเทียบทำเลที่พักใน กทม.และปริมณฑล ตาม **“เวลาเดินทางจริงด้วยรถไฟฟ้าทุกสาย (BTS/MRT/ARL/SRT สายสีแดง)”** และ **“ค่าครองชีพรวมจริงต่อเดือน (ค่าเช่าจริง + ค่าเดินทางจริง)”** ครับ (ในคลิป 25 วินาที ลองพิมพ์ค้นหาตึก G Tower พระราม 9 แล้วเทียบ 3 คอนโดจริง เห็นส่วนต่างเงินและชั่วโมงเดินทางต่อเดือนชัดเจนทันที)

สิ่งที่ทำในโปรเจกต์นี้ (Full-Stack + Spatial DB + Real Data Pipeline):
- **PostGIS Spatial Indexing (`GEOGRAPHY` + `GIST`) + OSRM Street Walking**: ใช้ KNN (`<->`) หาสถานีรถไฟฟ้าใกล้ออฟฟิศ 4 แห่งแรก จับคู่กับระยะเดินตามถนนและซอยจริงจาก **OSRM 11,103 เส้นทาง** รอบ **3,001 คอนโดและอพาร์ตเมนต์จริง** ครอบคลุม 191/192 สถานีทั่ว กทม.และปริมณฑล
- **Full Bangkok Transit Graph (Go / Dijkstra) + ค้นหาสถานี & ไฮไลท์สีเส้นทาง**: คำนวณเวลาและค่าโดยสารจริงบน **192 สถานี / 404 เส้นเชื่อม** ครบทั้ง BTS สุขุมวิท-สีลม-ทอง, MRT น้ำเงิน-ม่วง-เหลือง-ชมพู (+อิมแพ็ค), ARL และ SRT สายสีแดง คิดเวลาเปลี่ยนสายในค่าย (+3 นาที) และข้ามค่าย (+4–7 นาที พร้อมแยกค่าโดยสารและกฎส่วนต่อขยาย BTS +15฿ cap 62฿) พร้อมค้นหาผ่านสถานีรถไฟฟ้าและไฮไลท์สีเส้นทางแต่ละสายบนแผนที่
- **Honest Real-Market Pricing (ไม่เดาราคาจากโซน)**: ซิงค์ราคาเช่ารายเดือนจริงอัตโนมัติทุกเดือนผ่าน GitHub Actions จาก **RentHub & PropertyHub** (**2,310/3,001 ตึกตรง** + **190/192 สถานี** แยกคอนโด/อพาร์ตเมนต์ชัดเจน) เสริมด้วยระบบรายงานราคาเช่าจริงจากผู้เช่า (IP-hash rate limit + outlier detection) และลิงก์เปิดหน้าประกาศจริงใน 1 คลิก
- **Upstash Redis Caching + Region Co-location (`sin1`)**: ปัดพิกัดออฟฟิศ ~100 เมตรเพื่อแชร์แคช พร้อมปักหมุด Vercel Services ไว้ที่สิงคโปร์ (`sin1`) คู่กับ Supabase PostGIS และ Upstash Redis ลด latency จาก ~2.2 วิ เหลือ **~11–25 ms เมื่อ `X-Cache: HIT`** (โชว์สดบนหน้าเว็บ พร้อม graceful fallback)
- **Free OSM Place Search + Compare 3 Locations**: พิมพ์ค้นหาชื่อตึกออฟฟิศ/ห้างใน กทม. ฟรี (OpenStreetMap Photon + Nominatim) หรือลากหมุดเองได้ทันที พร้อมเทียบ 3 ทำเลข้างกันทั้งแบบเต็มเดือน 22 วัน และ Hybrid 12 วัน

ลองกดเล่นได้เลยครับ (ไม่ต้องล็อกอิน):
Live Demo: https://bangkok-commute-map.vercel.app/
Source Code & PostGIS CI Tests: https://github.com/sing198/bangkok-commute-map

หากพี่ๆ HR หรือ Tech Lead กำลังมองหา **Junior Full-Stack / Backend Developer (Go, React/TypeScript, PostgreSQL/PostGIS, Redis)** สามารถทักมาพูดคุยได้เลยนะครับ ยินดีรับฟีดแบ็กเต็มที่ครับ!

#Golang #PostgreSQL #PostGIS #React #TypeScript #Redis #FullStackDeveloper #SoftwareEngineering #Bangkok

---

## Version 2: English (for international tech recruiters / English feed)

In Bangkok, straight-line apartment search is misleading — a cheaper condo farther out can quietly add thousands of baht in BTS/MRT/ARL/SRT transfers and dozens of hours commuting every month.

I built **Bangkok Commute Map** to rank and compare **3,001 real Bangkok condos & apartments** by **door-to-door rail commute time** and **True Monthly Cost (Real Rent + Rail + Feeder)**. In the 25s clip below, searching "G Tower" and comparing 3 real condos surfaces the exact monthly cost vs. commute-hours trade-off in seconds.

Engineering highlights:
- **PostgreSQL + PostGIS (`GEOGRAPHY(Point, 4326)` + `GIST`) + OSRM Street Walking**: KNN (`<->`) nearest-station lookup paired with **11,103 precomputed OSRM real street walking routes** across **3,001 real Bangkok residential buildings** covering 191/192 rail stations.
- **Full Greater Bangkok Dijkstra Engine (Go / Gin) + Rail Station Search & Color-Coded Line Highlights**: Covers **192 stations, 404 directed edges, and 65 official fare rules** across all 7 operators (BTS Green/Gold, MRT Blue/Purple/Yellow/Pink+Impact, ARL, SRT Red Lines) — with instant 192-station search, interactive line highlighting, same/cross-operator transfer modeling, BTS extension surcharges (+15 THB, 62 THB cap), direct same-station routing, and automatic walk-to-motorcycle-taxi feeder fallback.
- **Honest Real-Market Pricing Pipeline**: No guessed zone rents — a monthly GitHub Actions pipeline syncs real Thai monthly rental prices from **RentHub & PropertyHub** (**2,310/3,001 exact buildings** + **190/192 stations** strictly separated by condo vs. apartment), combined with crowdsourced tenant price reports (salted IP-hash rate limiting + outlier detection) and 1-click direct portal links.
- **Upstash Redis Cache + Region Co-location (`sin1`)**: Quantizes office coordinates to ~100m precision, exposes live `X-Cache: HIT/MISS` & `X-Query-Time-Ms` headers in the UI, and pinning Vercel Services to Singapore (`sin1`) beside Supabase PostGIS & Upstash Redis cut response times from ~2.2s cross-region down to **~11–25 ms on HIT** (~27–53 ms on PostGIS MISS).
- **Verified CI Pipeline**: GitHub Actions runs fare/transfer unit tests + real PostGIS & Redis integration tests with `-race` and seed idempotency checks.

Try it live (no sign-up): https://bangkok-commute-map.vercel.app/
GitHub Repo & CI: https://github.com/sing198/bangkok-commute-map

Open to Junior Full-Stack / Backend roles (Go, React/TypeScript, PostgreSQL, Redis). Feedback welcome!

#Go #PostGIS #PostgreSQL #Redis #React #TypeScript #FullStack #BackendEngineering
