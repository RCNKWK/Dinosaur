# Dino Jump 3D

เกมวิ่งกระโดดหลบกระบองเพชรและก้อนหิน แบบ **single player** ในเบราว์เซอร์
ไม่ต้องล็อกอิน ไม่ต้องสร้างห้อง และไม่ต้องมี WebSocket server

## เปิดเล่น

```sh
npm install
npm run dev
```

เปิด http://localhost:5173 แล้วกด **เริ่มวิ่ง**
มือถือบน Wi-Fi เดียวกันใช้ `http://<IP ของคอมพิวเตอร์>:5173`

- **Space / ↑ / W / แตะฉาก / ปุ่มกระโดด** — กระโดด (กระโดดซ้ำกลางอากาศไม่ได้)
- **P / Esc / ปุ่มพัก** — พักหรือเล่นต่อ
- สลับแท็บหรือออกจากหน้าต่าง — พักอัตโนมัติ กดเล่นต่อเมื่อกลับมา
- ชนสิ่งกีดขวาง — จบรอบ กดเล่นอีกครั้งได้ทันที
- คะแนนสูงสุดบันทึกในเบราว์เซอร์นี้ ถ้า storage ถูกปิด เกมยังเล่นได้

## Build / ตรวจสอบ

```sh
npm run typecheck
npm test
npm run build
npm start
```

`npm start` เสิร์ฟ build ที่ http://localhost:4173 (หรือ `$PORT`)
อัปโหลดไฟล์ใน `dist/` ไปยัง static hosting ได้ โดยรองรับการเสิร์ฟใต้ subfolder
แนะนำ Node.js 22+ และเบราว์เซอร์ที่รองรับ WebGL

## โครงสร้าง

- `shared/rules.ts` — ฟิสิกส์ กระโดด การชน คะแนน และการสร้างสิ่งกีดขวาง
- `shared/solo.ts` — วงจร single player พร้อม fixed timestep 60 Hz
- `client/src/game.ts` — เมนู HUD พักเกม ผลการเล่น และคะแนนสูงสุด
- `client/src/render/scene.ts` — ฉาก Three.js

เอกสาร `docs/game-kit/` และ `WORLD-STARTER.md` เป็นคู่มือสำหรับ multiplayer /
platform ในอนาคต ไม่ใช่ข้อกำหนดให้โหมด solo ต้องมี server
ซอร์ส multiplayer เดิมยังเก็บไว้ใน `server/` และ `client/src/net.ts`;
`dev:multiplayer` / `start:multiplayer` ใช้เปิด backend เดิมได้ แต่หน้าเกมปัจจุบันเป็น solo
