import { z } from "zod";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401, headers });
  if (user.status !== "APPROVED") return new Response(null, { status: 403, headers });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  const rows = await db()`SELECT encode(e.slip_image, 'base64') AS image FROM accounting_expenses e JOIN accounting_users actor ON actor.id = ${user.id} AND actor.status = 'APPROVED' WHERE e.id = ${id} AND (e.user_id = actor.id OR actor.role = 'ADMIN')`;
  if (!rows.length) return new Response(null, { status: 404, headers });
  return new Response(Buffer.from(rows[0].image, "base64"), { headers: { ...headers, "Content-Type": "image/jpeg", "Content-Disposition": 'inline; filename="slip.jpg"' } });
}
