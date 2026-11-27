"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, destroySession, requireAdmin, type User } from "@/lib/auth";

export type FormState = { error?: string };
const credentials = z.object({
  email: z.string().trim().email("กรุณากรอกอีเมลให้ถูกต้อง").max(254).transform(v => v.toLowerCase()),
  password: z.string().min(10, "รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร").max(128, "รหัสผ่านต้องไม่เกิน 128 ตัวอักษร"),
});

async function allowAttempt(email: string, action: string) {
  const key = createHash("sha256").update(`${action}:${email}`).digest("hex");
  const rows = await db()`INSERT INTO accounting_rate_limits (key, attempts, window_start) VALUES (${key}, 1, now()) ON CONFLICT (key) DO UPDATE SET attempts = CASE WHEN accounting_rate_limits.window_start < now() - interval '15 minutes' THEN 1 ELSE accounting_rate_limits.attempts + 1 END, window_start = CASE WHEN accounting_rate_limits.window_start < now() - interval '15 minutes' THEN now() ELSE accounting_rate_limits.window_start END RETURNING attempts`;
  return Number(rows[0].attempts) <= 10;
}

export async function register(_previous: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.extend({ name: z.string().trim().min(2, "กรุณากรอกชื่ออย่างน้อย 2 ตัวอักษร").max(100), confirmPassword: z.string() })
    .refine(v => v.password === v.confirmPassword, { message: "รหัสผ่านทั้งสองช่องไม่ตรงกัน", path: ["confirmPassword"] }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  let id: string;
  try {
    if (!await allowAttempt(email, "register")) return { error: "ทำรายการบ่อยเกินไป กรุณาลองอีกครั้งใน 15 นาที" };
    const passwordHash = await hashPassword(password);
    const rows = await db()`INSERT INTO accounting_users (name, email, password_hash) VALUES (${name}, ${email}, ${passwordHash}) ON CONFLICT (email) DO NOTHING RETURNING id`;
    if (!rows.length) return { error: "ไม่สามารถสมัครด้วยอีเมลนี้ได้ กรุณาเข้าสู่ระบบหรือติดต่อผู้ดูแล" };
    id = rows[0].id;
  } catch {
    return { error: "ระบบไม่สามารถสมัครสมาชิกได้ในขณะนี้ กรุณาลองใหม่" };
  }
  await createSession(id);
  redirect("/pending");
}

export async function login(_previous: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  let user: User;
  try {
    if (!await allowAttempt(email, "login")) return { error: "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอ 15 นาที" };
    const rows = await db()`SELECT * FROM accounting_users WHERE email = ${email}`;
    // Keep password hashing work for unknown accounts as well.
    const fallback = "00000000000000000000000000000000:" + "0".repeat(128);
    const valid = await verifyPassword(password, rows[0]?.password_hash ?? fallback);
    if (!rows.length || !valid) return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
    user = rows[0] as User;
  } catch {
    return { error: "ไม่สามารถเชื่อมต่อระบบได้ กรุณาลองใหม่" };
  }
  await createSession(user.id);
  redirect(user.status !== "APPROVED" ? "/pending" : user.role === "ADMIN" ? "/admin/users" : "/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function checkStatus() {
  revalidatePath("/pending");
  redirect("/");
}

export async function reviewUser(form: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().parse(form.get("userId"));
  const status = z.enum(["APPROVED", "REJECTED"]).parse(form.get("decision"));
  // Authorization is checked again inside the write to prevent stale privilege use.
  await db()`UPDATE accounting_users SET status = ${status}, reviewed_by = ${admin.id}, reviewed_at = now() WHERE id = ${id} AND role = 'USER' AND status = 'PENDING' AND EXISTS (SELECT 1 FROM accounting_users actor WHERE actor.id = ${admin.id} AND actor.role = 'ADMIN' AND actor.status = 'APPROVED')`;
  revalidatePath("/admin/users");
}
