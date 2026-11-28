import { getUser } from "@/lib/auth";
import { getCalendar } from "@/lib/calendar";
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  const user = await getUser();
  if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401, headers });
  if (user.status !== "APPROVED") return Response.json({ error: "บัญชีนี้ยังไม่ได้รับอนุมัติ" }, { status: 403, headers });
  return Response.json(await getCalendar(user, Object.fromEntries(new URL(request.url).searchParams)), { headers });
}
