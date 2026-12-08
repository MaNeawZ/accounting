"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import "./password-reset.css";

export function PasswordResetForm() {
  const [email,setEmail]=useState(""),[challenge,setChallenge]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[done,setDone]=useState(false);
  const [resendAt,setResendAt]=useState(0),[remaining,setRemaining]=useState(0);
  useEffect(()=>{
    if(!resendAt)return;
    const timer=window.setInterval(()=>setRemaining(Math.max(0,Math.ceil((resendAt-Date.now())/1000))),1000);
    return ()=>window.clearInterval(timer);
  },[resendAt]);
  async function send(body: Record<string,string>) {
    const response=await fetch("/api/password-reset",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok) {
      if(response.status===429){setResendAt(Date.now()+60000);setRemaining(60);}
      throw new Error(result.error||"ทำรายการไม่สำเร็จ");
    }
    return result;
  }
  async function requestCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();if(busy||remaining>0)return;
    setBusy(true);setError("");setMessage("");
    try {
      const result=await send({action:"request",email});
      setChallenge(result.challenge);setMessage(result.message);setRemaining(60);setResendAt(Date.now()+60000);
    } catch(cause) {setError(cause instanceof Error?cause.message:"เชื่อมต่อไม่สำเร็จ");}
    finally {setBusy(false);}
  }
  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;
    const fields=Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>;
    setBusy(true);setError("");
    try {await send({...fields,action:"reset",challenge});setDone(true);setChallenge("");setMessage("");}
    catch(cause) {setError(cause instanceof Error?cause.message:"เชื่อมต่อไม่สำเร็จ");}
    finally {setBusy(false);}
  }
  return <><span className="eyebrow">RESET YOUR PASSWORD</span><h2>{done?"ตั้งรหัสผ่านใหม่สำเร็จ":"ลืมรหัสผ่าน"}</h2><p className="intro">{done?"กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่ อุปกรณ์เดิมทั้งหมดออกจากระบบแล้ว":challenge?"กรอก OTP 6 หลักจากอีเมล และกำหนดรหัสผ่านใหม่":"กรอกอีเมลที่สมัครไว้ เพื่อรับรหัส OTP สำหรับตั้งรหัสผ่านใหม่"}</p>
    {done?<Link className="button primary full" href="/login">กลับไปเข้าสู่ระบบ</Link>:<>
      {message&&<p className="reset-message" role="status">{message}</p>}
      {challenge?<><div className="reset-address"><span>{email}</span><button type="button" disabled={busy} onClick={()=>{setChallenge("");setError("");setMessage("");}}>เปลี่ยนอีเมล</button></div><form key={challenge} onSubmit={reset} className="auth-form"><fieldset disabled={busy}>
        <label htmlFor="otp">รหัส OTP<input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder="รหัส 6 หลัก" required /></label><p className="reset-help">OTP มีอายุ 5 นาที ใช้ได้ครั้งเดียว และกรอกผิดได้ไม่เกิน 5 ครั้ง</p>
        <label htmlFor="new-password">รหัสผ่านใหม่<input id="new-password" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} placeholder="อย่างน้อย 10 ตัวอักษร" required /></label>
        <label htmlFor="confirm-password">ยืนยันรหัสผ่านใหม่<input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
        <button className="button primary full">{busy?"กำลังบันทึก…":"ตั้งรหัสผ่านใหม่"}</button></fieldset></form><button type="button" className="button subtle full" disabled={busy||remaining>0} onClick={()=>void requestCode()}>{remaining>0?`ส่ง OTP ใหม่ได้ใน ${remaining} วินาที`:"ส่ง OTP อีกครั้ง"}</button></>:<form className="auth-form" onSubmit={requestCode}><label htmlFor="reset-email">อีเมลที่สมัครไว้<input id="reset-email" type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} maxLength={254} disabled={busy} required /></label><button className="button primary full" disabled={busy||remaining>0}>{busy?"กำลังขอรหัส…":remaining>0?`ขอใหม่ได้ใน ${remaining} วินาที`:"ส่งรหัส OTP"}</button></form>}
      {error&&<p className="form-error reset-error" role="alert">{error}</p>}<p className="switch-auth"><Link href="/login">กลับไปเข้าสู่ระบบ</Link></p></>}
  </>;
}
