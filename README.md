# Accounting Workspace

## ปฏิทินและการแจ้งเตือน

ดูงบใช้ได้ต่อวันในภาพรวม เปิดปฏิทินเพื่อดูรายจ่ายรายวัน และตั้งค่าแจ้งเตือนรายจ่ายของคู่/ใกล้เกินงบในศูนย์แจ้งเตือน ดู [คู่มือปฏิทินและแจ้งเตือน](docs/calendar-notifications.md)

## แดชบอร์ดการเงิน

เมนูภาพรวมแสดงรายรับ รายจ่าย ยอดสุทธิ กราฟหมวดหมู่ รายจ่ายแยกผู้ใช้ รายการล่าสุด งบรายเดือน เป้าหมายออม และเปรียบเทียบเดือนก่อน พร้อมตัวกรองวัน/สัปดาห์/เดือน/ปี/ช่วงวันที่ ดู [คู่มือแดชบอร์ด](docs/dashboard.md)

## CI/CD บน Vercel

ตั้งค่า Vercel ให้ใช้ Production Branch `prd` และเพิ่ม `DATABASE_URL` ครั้งแรก จากนั้นทุก push หรือ merge เข้า `prd` จะ deploy อัตโนมัติ พร้อม GitHub Actions ตรวจโค้ดบน `dev` / `prd` ดูขั้นตอนใน [คู่มือ Deploy](docs/deployment.md)

## บัญชีคู่

ผูกบัญชีด้วยคำขอที่อีกฝ่ายต้องยอมรับ เพื่อดูรายจ่ายของทั้งคู่ แบ่งค่าใช้จ่าย คำนวณหนี้สุทธิ และบันทึกเงินเก็บ/เงินต้นลงทุนร่วม ดู [คู่มือบัญชีคู่](docs/couple.md)

ระบบ Login / Register ด้วย Next.js App Router, TypeScript และ Neon PostgreSQL

## เริ่มใช้งาน

ต้องใช้ Node.js 22.13 ขึ้นไป (แนะนำ Node.js LTS)

```powershell
npm.cmd install
Copy-Item .env.example .env.local
# แก้ DATABASE_URL ใน .env.local ให้เป็น Neon connection string
npm.cmd run db:migrate
npm.cmd run admin:create
npm.cmd run dev
```

เปิด http://localhost:3000 สำหรับเครื่องนี้ตั้งค่า `.env.local` และสร้างตารางแล้ว ไม่ต้องคัดลอก `.env.example` ทับ

Admin เริ่มต้นของเครื่องนี้ดูได้จาก `.admin-credentials.local.txt` ซึ่งไม่ถูกติดตามโดย Git เก็บรหัสผ่านไว้ในที่ปลอดภัยและลบไฟล์เมื่อบันทึกแล้ว

`npm.cmd run admin:create` ใช้สร้าง Admin เพิ่มจาก terminal โดยถามชื่อ อีเมล และรหัสผ่านแบบซ่อน ไม่เปลี่ยนบัญชีเดิมที่ใช้อีเมลซ้ำ และไม่มีทางสมัคร Admin จากหน้าเว็บ

## การทำงาน

- สมัคร `/register` → สร้างสมาชิก `USER / PENDING` และพาไป `/pending`
- Login `/login` → บัญชีที่ยังไม่อนุมัติเข้าได้เฉพาะหน้าสถานะ
- Admin เข้า `/admin/users` เพื่ออนุมัติหรือปฏิเสธสมาชิก พร้อมตัวกรองและแบ่งหน้า
- สมาชิก `APPROVED` เข้า `/dashboard` ได้
- ตรวจสถานะและสิทธิ์จากฐานข้อมูลทุก request ที่เข้าถึงข้อมูล ไม่เชื่อ role/status จาก client
- Session เป็น random token เก็บเฉพาะ SHA-256 hash ในฐานข้อมูล อายุ 7 วัน Cookie เป็น HttpOnly / SameSite=Lax และ Secure ใน production
- รหัสผ่าน 10–128 ตัวอักษร เก็บด้วย scrypt และ salt แยกรายบัญชี
- จำกัดการ Login และ Register ต่ออีเมลอย่างละ 10 ครั้งใน 15 นาทีผ่านฐานข้อมูล และ Server Actions ตรวจ Origin เพื่อป้องกัน CSRF
- เก็บผู้อนุมัติและเวลาตรวจสอบใน `reviewed_by` / `reviewed_at`

## โครงสร้าง

```text
src/
  app/
    actions.ts            # สมัคร, เข้าสู่ระบบ, ออกจากระบบ, อนุมัติ
    login/page.tsx
    register/page.tsx
    pending/page.tsx
    dashboard/page.tsx
    admin/users/page.tsx
    globals.css
  components/             # ฟอร์มและ layout ที่ใช้ร่วมกัน
  lib/
    db.ts                 # Neon SQL แบบ parameterized
    auth.ts               # session และการตรวจสิทธิ์ server-side
    password.ts           # scrypt hashing
database/schema.sql       # schema แบบเพิ่มตาราง ไม่ลบข้อมูลเดิม
scripts/
  db-migrate.mjs          # สร้างตารางด้วย transaction
  create-admin.mjs        # สร้าง Admin ผ่าน terminal
  test-auth.mjs           # integration test กับ server และฐานข้อมูลจริง
.env.example              # ตัวอย่าง config ไม่มี secret
```

ตาราง: `accounting_users`, `accounting_sessions`, `accounting_rate_limits` ไม่แตะตารางอื่นในฐานข้อมูล

## ตรวจสอบและ production

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run start
```

รัน integration test ในอีก terminal ขณะที่ dev server ทำงาน:

```powershell
node scripts/test-auth.mjs
```

Test สร้างบัญชีอีเมลสุ่มในโดเมน `.invalid` และลบบัญชีเหล่านั้นหลังทดสอบ ครอบคลุม register, ป้องกันแก้ role/status, สิทธิ์ pending/user/admin, approve/reject, duplicate email, รหัสผ่าน, session expiry และ logout

Production ต้องตั้ง `DATABASE_URL` ที่ hosting ใช้ Node.js server และ HTTPS เนื่องจาก production cookie บังคับ Secure ดูขั้นตอนใน [คู่มือ Deploy](docs/deployment.md)

ระบบมีสมาชิก การอนุมัติ และบันทึกรายจ่ายจากสลิป ดูวิธีใช้ใน [คู่มือรายจ่าย](docs/expenses.md) ยังไม่มีอีเมลแจ้งเตือนหรือรีเซ็ตรหัสผ่าน

เอกสารอ้างอิง: [Next.js authentication](https://nextjs.org/docs/app/guides/authentication), [Neon serverless driver](https://neon.com/docs/serverless/serverless-driver)

ตั้งงบของกินรายวันแยกตามเดือน พร้อมดูวันที่เกินงบและรายการอาหารได้ในภาพรวมการเงินและปฏิทิน ดู [คู่มืองบของกิน](docs/food-budget.md)

เปิด Push บนอุปกรณ์ได้จากศูนย์แจ้งเตือน พร้อมปุ่มส่งทดสอบ ดู [คู่มือ Push Notifications](docs/push-notifications.md)
