# Deploy อัตโนมัติบน Vercel

ใช้ GitHub Actions สำหรับ CI และ Vercel Git Integration สำหรับ CD

| เหตุการณ์ | ผลลัพธ์ |
| --- | --- |
| Push ไป `dev` | GitHub ตรวจ lint, TypeScript และ production build |
| เปิดหรืออัปเดต PR เข้า `dev` / `prd` | GitHub ตรวจ lint, TypeScript และ production build |
| Merge PR เข้า `prd` หรือ push ไป `prd` | GitHub ตรวจ CI และ Vercel build / deploy อัตโนมัติ |
| Push ไป branch อื่น | ไม่ trigger Vercel Git deployment เมื่อ branch นั้นมี `vercel.json` ชุดนี้ |

Vercel รัน `npm run ci` เองก่อน deploy ทุกครั้ง ถ้า lint, TypeScript หรือ build ไม่ผ่าน จะไม่แทนที่ production เดิม โดย GitHub Actions และ Vercel ทำงานแยกกัน ไม่ได้รอผลของกันและกัน

## ตั้งค่า Vercel ครั้งแรก

1. เข้า [New Project](https://vercel.com/new) และ Import GitHub repository `MaNeawZ/accounting` หรือเชื่อม repository นี้ในโปรเจกต์เดิม
2. ใช้ Framework Preset **Next.js**, Root Directory เป็นราก repository และ Node.js **22.x**
3. ตั้ง Production Branch เป็น **`prd`** ใน Project Settings → Environments → Production → Branch Tracking (บาง UI อยู่ใน Settings → Git → Production Branch) ต้องตั้งค่าข้อนี้ใน Vercel เพราะ `vercel.json` กำหนด branch ที่ deploy ได้ แต่ไม่ได้กำหนดว่า branch ใดเป็น Production
4. เพิ่ม `DATABASE_URL` ใน Environment Variables สำหรับ **Production** โดยใช้ connection string จาก `.env.local` ของเครื่องนี้ อย่าเติม prefix `NEXT_PUBLIC_`
5. Deploy จาก `prd` เป็นครั้งแรก หาก import แล้วระบบสร้าง deployment จาก default branch `main` ให้ตั้ง branch ตามข้อ 3 แล้ว deploy `prd` อีกครั้ง

หลังตั้งค่าครบ เมื่อ `prd` มี commit ใหม่ Vercel จะอัปเดต production อัตโนมัติ ไม่ต้องตั้ง `VERCEL_TOKEN`, `VERCEL_ORG_ID` หรือ `VERCEL_PROJECT_ID` ใน GitHub

ไฟล์ `.env.local` และรหัสผ่าน Admin ไม่ได้อยู่ใน Git และไม่ถูกอัปโหลดไป Vercel บัญชี Admin ใช้ต่อได้หาก Production ต่อ Neon ฐานเดียวกับเครื่องนี้

## การใช้งานประจำวัน

```powershell
git switch dev
git pull --ff-only
# แก้โค้ดและทดสอบ
git add .
git commit -m "Describe the change"
git push origin dev
```

เปิด Pull Request จาก `dev` เข้า `prd` รอ CI ผ่าน แล้ว merge ตรวจสถานะที่ GitHub → Actions และ Vercel → Deployments

สามารถตั้ง GitHub branch protection/ruleset ให้ `prd` ต้องผ่าน check **Lint, TypeScript and production build** ก่อน merge ได้ การตั้งค่า repository ข้อนี้ไม่ได้เกิดจาก workflow YAML โดยอัตโนมัติ

## ฐานข้อมูล

Schema ปัจจุบันถูกสร้างใน Neon แล้ว หากเปลี่ยนไปใช้ฐานใหม่ ให้ตั้ง `DATABASE_URL` ให้ตรงฐานนั้น และรัน `npm run db:migrate` ตามด้วย `npm run admin:create` จากเครื่องที่ได้รับสิทธิ์ก่อนเปิดใช้งาน

Pipeline ไม่สร้าง Admin และไม่รัน integration test ที่เขียนข้อมูลลง Production การเปลี่ยน schema ในอนาคตต้องจัด migration ให้เสร็จก่อนปล่อยโค้ดที่ต้องใช้ schema ใหม่

## ไฟล์ที่เกี่ยวข้อง

- `.github/workflows/ci.yml`: ตรวจ push และ PR ของ `dev` / `prd`
- `vercel.json`: เปิด Git deployment เฉพาะ `prd` พร้อมคำสั่ง install/build
- `package.json`: `npm run ci` รวม lint, typecheck และ build

อ้างอิง: [Vercel Git integration](https://vercel.com/docs/git), [การเลือก branch ที่ deploy](https://vercel.com/docs/project-configuration/git-configuration), [แนวทาง CI/CD ของ Vercel](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel)
