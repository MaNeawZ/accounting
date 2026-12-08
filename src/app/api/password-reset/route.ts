import { after } from "next/server";
import { allowResetVerification, completePasswordReset, requestPasswordReset, resetEmail, resetSubmission, ResetRateLimit } from "@/lib/password-reset";
import { resetMailConfigured } from "@/lib/reset-mail";

export const runtime="nodejs";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store",Vary:"Origin"};
const fail=(error: string,status=400)=>Response.json({error},{status,headers});
export async function POST(request: Request) {
  try {const origin=request.headers.get("origin");if (!origin || new URL(origin).host!==request.headers.get("host")) return fail("คำขอไม่ถูกต้อง",403);} catch {return fail("คำขอไม่ถูกต้อง",403);}
  let body: Record<string,unknown>;
  try {
    if (Number(request.headers.get("content-length"))>4096 || !request.body) return fail("ข้อมูลใหญ่เกินไป",413);
    const reader=request.body.getReader(),chunks: Uint8Array[]=[];let size=0;
    while(true) {const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return fail("ข้อมูลใหญ่เกินไป",413);}chunks.push(value);}
    body=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!body || typeof body!=="object" || Array.isArray(body)) return fail("ข้อมูลไม่ถูกต้อง");
  } catch {return fail("ข้อมูลไม่ถูกต้อง");}
  const client=(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown").slice(0,100);
  try {
    if(body.action==="request") {
      const parsed=resetEmail.safeParse(body.email);if(!parsed.success)return fail(parsed.error.issues[0].message);
      if(!resetMailConfigured())return fail("ระบบส่งอีเมลยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแล",503);
      const {challenge,deliver}=await requestPasswordReset(parsed.data,client);after(deliver);
      return Response.json({challenge,expiresIn:300,resendAfter:60,message:"หากอีเมลนี้มีบัญชีในระบบ คุณจะได้รับ OTP ทางอีเมล กรุณาตรวจกล่องจดหมายและจดหมายขยะ"},{status:202,headers});
    }
    if(body.action==="reset") {
      const parsed=resetSubmission.safeParse(body);if(!parsed.success)return fail(parsed.error.issues[0].message);
      await allowResetVerification(client);
      if(!await completePasswordReset(parsed.data))return fail("OTP ไม่ถูกต้อง หมดอายุ ใช้แล้ว หรือกรอกผิดเกินกำหนด กรุณาขอรหัสใหม่");
      return Response.json({ok:true},{headers});
    }
    return fail("คำขอไม่ถูกต้อง");
  } catch(error) {
    if(error instanceof ResetRateLimit)return Response.json({error:"ขอรหัสบ่อยเกินไป กรุณารออย่างน้อย 1 นาที หากยังส่งไม่ได้ให้ลองอีกครั้งใน 15 นาที"},{status:429,headers:{...headers,"Retry-After":"60"}});
    return fail("ทำรายการไม่สำเร็จ กรุณาลองใหม่",503);
  }
}
