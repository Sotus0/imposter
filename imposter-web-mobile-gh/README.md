
# Imposter Web (Fake-it style party game)

A lightweight web implementation of the "spot the imposter" word-clue party game using **Node.js + Express + Socket.IO**.

## Run locally

```bash
cd server
npm install
npm start
```
Open http://localhost:3000 on phones/laptops in the same network to play together.

## How to play
1. One player creates a room and shares the 6-letter room code.
2. Everyone joins with a nickname (need 3+ players).
3. Host configures **rounds** and optional **category**, then starts.
4. Each round everyone gets the same secret word **except one Imposter** (who sees "???").
5. Players take turns giving short, clever hints.
6. Then everyone votes the suspected Imposter.
7. Scores:
   - If Imposter is caught: +1 to each civilian.
   - If Imposter survives: +2 to the Imposter.
8. Repeat until the configured number of rounds.

## Features
- Lobby with host controls
- Private word delivery per player
- Turn-based hint phase with timers
- Vote phase with timers and instant tally
- Reveal + scoring + next round
- Mobile-friendly UI
- Simple word bank in `server/words.json` (edit/add categories easily)

## Deploy (one-box)
- Any Node hosting (Render, Fly, Railway, VPS). Serve the static `/client` via Express for simplicity.

## Notes
- This demo keeps room state **in memory**. For production, add persistence (e.g., Redis) and auth.
- Basic moderation only (length limits). Consider profanity filters for public rooms.


## Deploy ด้วย GitHub
### ตัวเลือก A: GitHub Pages (ฝั่ง Client)
ใช้สำหรับโฮสต์หน้าเว็บ (ต้องมีเซิร์ฟเวอร์ Socket.IO แยก)
1. สร้าง GitHub repo แล้วอัปโหลดโฟลเดอร์ทั้งหมด
2. ไปที่ Settings → Pages → เลือก deploy จาก branch `main` และโฟลเดอร์ `/client`
3. ได้ลิงก์ `https://<username>.github.io/<repo>/` สำหรับหน้าเกม
4. ปรับ `server` ให้รันที่ Render/Railway (ดูตัวเลือก B) แล้วเล่นผ่านหน้า Pages ได้เลย

> หมายเหตุ: GitHub Pages เป็น static hosting — รัน Node server ไม่ได้

### ตัวเลือก B: Render/Railway/Fly (ฝั่ง Server จาก GitHub Repo)
1. ล็อกอิน Render.com (หรือ Railway/Fly) แล้วกด “New Web Service”
2. เลือก repo นี้ → `Root Directory` เป็น `server/`
3. Build Command: `npm install` • Start Command: `npm start`
4. เมื่อ deploy เสร็จ คุณจะได้ URL เช่น `https://imposter-web.onrender.com`
5. เปิด client (หน้า Pages) จะติดต่อ server เดียวกันอัตโนมัติ (เพราะ client เสิร์ฟจาก Express ใน demo)  
   - ถ้าโฮสต์ client บน Pages แทน ให้แก้ใน `client/index.html` เพื่อชี้ `<script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>` และใน `client.js` ให้ใช้ `io("https://your-server.onrender.com")`

### ปรับค่าเพื่อชี้ไปยังเซิร์ฟเวอร์ภายนอก
ใน `client/client.js` บรรทัดแรกแก้เป็น:
```js
const socket = io("https://your-server.onrender.com");
```
จากนั้น push โค้ดขึ้น GitHub และให้ Pages/Render redeploy

### PWA (ติดตั้งลงมือถือได้)
- เพิ่ม `manifest.json` + `sw.js` แล้ว: ผู้ใช้เปิดด้วย Chrome/Safari จะกด Add to Home Screen ได้
- ไอคอน `icon-192.png`/`icon-512.png` สามารถใส่ของแบรนด์คุณเองใน `client/`

### UX มือถือที่ปรับเพิ่ม
- ขนาดปุ่ม/อินพุตใหญ่ขึ้น (ขั้นต่ำ 44px), sticky แถบส่งคำใบ้ด้านล่าง, grid โหวต 2 คอลัมน์บนจอเล็ก
- ฟอนต์/ระยะห่างปรับแบบ mobile-first
