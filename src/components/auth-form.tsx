"use client";
import { useActionState } from "react";
import Link from "next/link";
import { login, register } from "@/app/actions";
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const signingUp = mode === "register";
  const [state, action, pending] = useActionState(signingUp ? register : login, {});
  return <><span className="eyebrow">{signingUp ? "JOIN YOUR TEAM" : "WELCOME BACK"}</span><h2>{signingUp ? "สร้างบัญชีของคุณ" : "ยินดีต้อนรับกลับ"}</h2><p className="intro">{signingUp ? "สมัครสมาชิกเพื่อขอเข้าใช้งานพื้นที่ทำงานของทีม" : "เข้าสู่ระบบเพื่อเริ่มต้นทำงานกับทีมของคุณ"}</p>
    <nav className="auth-tabs" aria-label="บัญชีผู้ใช้"><Link href="/login" aria-current={!signingUp ? "page" : undefined}>เข้าสู่ระบบ</Link><Link href="/register" aria-current={signingUp ? "page" : undefined}>สมัครสมาชิก</Link></nav>
    <form action={action} className="auth-form">
      {signingUp && <label htmlFor="name">ชื่อ–นามสกุล<input id="name" name="name" autoComplete="name" placeholder="ชื่อและนามสกุลของคุณ" minLength={2} maxLength={100} required /></label>}
      <label htmlFor="email">อีเมล<input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" maxLength={254} required /></label>
      <label htmlFor="password">รหัสผ่าน<input id="password" name="password" type="password" autoComplete={signingUp ? "new-password" : "current-password"} placeholder={signingUp ? "อย่างน้อย 10 ตัวอักษร" : "กรอกรหัสผ่านของคุณ"} minLength={10} maxLength={128} required /></label>
      {signingUp && <label htmlFor="confirmPassword">ยืนยันรหัสผ่าน<input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" placeholder="กรอกรหัสผ่านอีกครั้ง" minLength={10} maxLength={128} required /></label>}
      {state.error && <p className="form-error" role="alert">{state.error}</p>}<button className="button primary full" disabled={pending}>{pending ? "กำลังดำเนินการ…" : signingUp ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}</button>
    </form>{!signingUp && <p className="switch-auth"><Link href="/forgot-password">ลืมรหัสผ่าน?</Link></p>}<div className="info-note"><span aria-hidden="true">◇</span><p>{signingUp ? "หลังสมัคร บัญชีของคุณจะรอการอนุมัติจาก Admin ก่อนเข้าใช้งานระบบ" : "เฉพาะบัญชีที่ได้รับการอนุมัติจาก Admin เท่านั้นที่เข้าใช้งานระบบได้"}</p></div><p className="switch-auth">{signingUp ? "มีบัญชีอยู่แล้ว?" : "ยังไม่มีบัญชี?"} <Link href={signingUp ? "/login" : "/register"}>{signingUp ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}</Link></p></>;
}
