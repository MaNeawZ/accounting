import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";

const COOKIE = "accounting_session";
export type User = { id: string; name: string; email: string; role: "ADMIN" | "USER"; status: "PENDING" | "APPROVED" | "REJECTED" };
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export async function getSessionHash() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? digest(token) : null;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 7 * 86400000);
  const jar = await cookies();
  const previous = jar.get(COOKIE)?.value;
  if (previous) await db()`DELETE FROM accounting_sessions WHERE token_hash = ${digest(previous)}`;
  await db()`INSERT INTO accounting_sessions (token_hash, user_id, expires_at) VALUES (${digest(token)}, ${userId}, ${expires.toISOString()})`;
  jar.set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires });
}

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db()`SELECT u.id, u.name, u.email, u.role, u.status FROM accounting_users u JOIN accounting_sessions s ON s.user_id = u.id WHERE s.token_hash = ${digest(token)} AND s.expires_at > now()`;
  return (rows[0] as User | undefined) ?? null;
}

export async function requireApproved() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.status !== "APPROVED") redirect("/pending");
  return user;
}

export async function requireAdmin() {
  const user = await requireApproved();
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db()`DELETE FROM accounting_sessions WHERE token_hash = ${digest(token)}`;
  jar.delete(COOKIE);
}
