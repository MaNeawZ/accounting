import { z } from "zod";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser(); if (!user) return new Response(null, { status: 401, headers });
  if (user.status !== "APPROVED") return new Response(null, { status: 403, headers });
  const { id } = await params; if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  const rows = await db()`SELECT encode(coalesce(r.slip_image,b.slip_image),'base64') AS image FROM accounting_couple_repayments r LEFT JOIN accounting_repayment_batches b ON b.id=r.batch_id JOIN accounting_couples p ON p.id=r.couple_id AND p.status='ACTIVE' JOIN accounting_couple_members viewer ON viewer.couple_id=p.id AND viewer.user_id=${user.id} JOIN accounting_couple_members payer_member ON payer_member.couple_id=p.id AND payer_member.user_id=r.payer_id JOIN accounting_couple_members recipient_member ON recipient_member.couple_id=p.id AND recipient_member.user_id=r.recipient_id JOIN accounting_users payer ON payer.id=r.payer_id AND payer.status='APPROVED' JOIN accounting_users recipient ON recipient.id=r.recipient_id AND recipient.status='APPROVED' WHERE r.id=${id} AND ${user.id} IN (r.payer_id,r.recipient_id)`;
  if (!rows[0]?.image) return new Response(null, { status: 404, headers });
  return new Response(Buffer.from(rows[0].image,"base64"), { headers: { ...headers, "Content-Type": "image/jpeg", "Content-Disposition": 'inline; filename="repayment-slip.jpg"' } });
}
