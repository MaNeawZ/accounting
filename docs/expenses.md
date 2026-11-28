# บันทึกรายจ่ายจากสลิป

## วิธีใช้งาน

1. เข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ แล้วเปิดเมนู **รายจ่าย**
2. กด **บันทึกรายจ่าย** และเลือกรูป JPG, PNG หรือ WebP ขนาดต้นฉบับไม่เกิน 15 MB
3. ระบบย่อภาพและอ่านภาษาไทย/อังกฤษด้วย Tesseract.js ในเบราว์เซอร์ โดยโหลด worker, WebAssembly และโมเดลภาษาจากเว็บไซต์นี้
4. ตรวจและแก้ชื่อรายการ จำนวนเงิน และวันที่ที่อ่านได้ หากอ่านไม่สำเร็จสามารถกรอกเองได้ ระบบจะไม่เลือกจำนวนเงินที่กำกวมให้อัตโนมัติ
5. พิมพ์ค้นหาประเภท เช่น **ของกิน / หนี้ / ของใช้ / ค่าน้ำมัน** หรือพิมพ์ชื่อใหม่แล้วกด **เพิ่ม** ประเภทที่เพิ่มจะถูกเลือกทันทีและเก็บไว้ใช้ครั้งต่อไป
6. ติ๊กยืนยันว่าตรวจสอบข้อมูลแล้ว จากนั้นกด **บันทึกรายจ่าย**

หน้ารายจ่ายแสดงยอดรวมตามตัวกรอง ประเภท เดือน และแบ่งหน้าครั้งละ 25 รายการ กดรายการเพื่อดูรายละเอียดและรูปสลิป

## สิทธิ์และการเก็บข้อมูล

- สมาชิกเห็นเฉพาะรายจ่ายของตัวเอง Admin เห็นรายจ่ายของทุกคน พร้อมชื่อเจ้าของ
- ประเภทที่เพิ่มเป็นของบัญชีผู้เพิ่ม สมาชิกอื่นจะไม่เห็นหรือเลือกใช้ได้ ยกเว้น Admin ประเภทชื่อซ้ำในบัญชีเดียวกันจะใช้รายการเดิม และประเภทเริ่มต้นยังใช้ได้เหมือนเดิม
- ตรวจ session และสิทธิ์ที่ server ทั้งหน้ารายการ รายละเอียด และ API รูป แม้เดา UUID หรือแก้ URL ก็เปิดข้อมูลคนอื่นไม่ได้
- เจ้าของรายการมาจาก session เท่านั้น การส่ง `user_id` หรือ `role` เพิ่มจาก client ไม่มีผล
- ต้องเป็นบัญชี `APPROVED` จึงบันทึกหรือดูสลิปได้
- รูปเก็บเป็น JPEG ในคอลัมน์ `bytea` ของ Neon ไม่มี URL public หรือไฟล์บน filesystem ของ Vercel
- API รูปส่ง `Cache-Control: private, no-store` และไม่ใช้ Next.js public image optimizer
- เก็บข้อความ OCR พร้อมรายการเพื่อให้ตรวจย้อนกลับได้ ข้อความเป็นข้อมูลที่ผู้ใช้อัปโหลด ไม่ใช่หลักฐานว่าสลิปหรือการโอนเป็นของจริง
- มี submission ID ป้องกันบันทึกซ้ำจากการกดซ้ำหรือ retry request เดิม

## ขนาดรูปและ Vercel

Client ย่อภาพด้านยาวไม่เกิน 2,000 px และส่ง JPEG ไม่เกิน 2 MB ส่วน server ตรวจรูปจริงด้วย Sharp, ลบ metadata และเก็บ JPEG ไม่เกิน 1 MB/รายการ รูปที่ซับซ้อนเกินขนาดให้ครอบเฉพาะสลิปแล้วลองใหม่

Request จำกัดที่ 3 MB รวม multipart overhead เพื่อใช้งานภายใต้ขนาด request ปกติของ Vercel โดยไม่ต้องเปิด large body beta หรือเพิ่มบริการเก็บไฟล์ ต้องรักษา `DATABASE_URL` ให้เป็น secret ฝั่ง server เท่านั้น

## ตั้งค่าและ schema

```powershell
npm.cmd install
npm.cmd run db:migrate
npm.cmd run dev
```

`postinstall` จะรัน `scripts/prepare-ocr.mjs` เพื่อคัดลอก worker, core และโมเดลภาษาจาก npm packages ไป `public/ocr/` โดยอัตโนมัติ ไฟล์ที่ generate ไม่ถูก commit แต่ถูกสร้างตอน `npm ci` บน Vercel ด้วย ไม่มี API key หรือ environment variable ใหม่

Migration เพิ่มตาราง `accounting_expenses` และ indexes โดยไม่ลบข้อมูลเดิม หาก Production ใช้ Neon ฐานเดียวกับ `.env.local` สามารถใช้ schema ที่ migrate แล้วได้ทันที หากใช้คนละฐานต้อง migrate ฐาน Production ก่อน deploy โค้ดใหม่

## ทดสอบ

```powershell
npm.cmd run ci
npm.cmd run test:ocr
# เปิด dev server ไว้ในอีก terminal แล้วรัน
npm.cmd run test:expenses
npm.cmd run test:auth
```

- Unit tests: แปลงข้อความสลิป, เลขไทย, วันที่ พ.ศ., จำนวนเงิน และ validation
- OCR smoke test: รัน Tesseract ภาษาไทย/อังกฤษจริงกับรูปใบเสร็จจำลอง ใช้โมเดลภาษาในเครื่อง ไม่เรียก CDN
- Integration test: upload, ไฟล์ผิดประเภท/เสีย/เกินขนาด, validation, CSRF, duplicate submission, รายการและยอดรวมตามสิทธิ์, รายละเอียด, รูปส่วนตัว และการถอนสิทธิ์ Admin
- Integration test สร้างเฉพาะบัญชีสุ่มในโดเมน `.invalid` แล้วลบ fixtures เมื่อจบ ไม่ใช้บัญชีผู้ใช้จริง

อ้างอิง: [Tesseract.js API](https://github.com/naptha/tesseract.js/blob/master/docs/api.md), [Vercel payload limits](https://vercel.com/docs/functions/limitations)
