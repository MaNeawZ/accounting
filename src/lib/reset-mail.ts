import "server-only";
import { createTransport } from "nodemailer";

export const RESET_SENDER = "B6204730@g.sut.ac.th";
export function resetMailConfigured() { return Boolean(process.env.SMTP_PASS?.trim()); }
export async function sendResetOtp(email: string, otp: string) {
  if (!resetMailConfigured()) throw new Error("MAIL_NOT_CONFIGURED");
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || "465");
  if (![465,587].includes(port)) throw new Error("INVALID_SMTP_PORT");
  const transport = createTransport({
    host, port, secure: port === 465, requireTLS: true,
    auth: { user: process.env.SMTP_USER || RESET_SENDER, pass: host === "smtp.gmail.com" ? process.env.SMTP_PASS!.replace(/\s/g,"") : process.env.SMTP_PASS! },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false,
  });
  try {
    const result = await transport.sendMail({
      from: { name: "บัญชี · Accounting", address: RESET_SENDER }, to: email,
      subject: "รหัส OTP สำหรับตั้งรหัสผ่านใหม่ · บัญชี",
      text: `รหัส OTP สำหรับตั้งรหัสผ่านใหม่ของคุณคือ ${otp}\nรหัสนี้มีอายุ 5 นาที และใช้ได้ครั้งเดียว\nหากคุณไม่ได้ขอเปลี่ยนรหัสผ่าน ไม่ต้องดำเนินการใด ๆ และอย่าส่งรหัสนี้ให้ผู้อื่น`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:32px;color:#123f34"><h2>ตั้งรหัสผ่านใหม่</h2><p>รหัส OTP ของคุณ</p><p style="font-size:36px;font-weight:bold;letter-spacing:8px">${otp}</p><p>รหัสนี้มีอายุ <strong>5 นาที</strong> และใช้ได้ครั้งเดียว</p><p>หากคุณไม่ได้ขอเปลี่ยนรหัสผ่าน ไม่ต้องดำเนินการใด ๆ และอย่าส่งรหัสนี้ให้ผู้อื่น</p></div>`,
    });
    if (!result.accepted?.length) throw new Error("MAIL_REJECTED");
  } finally { transport.close(); }
}
