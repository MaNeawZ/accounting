import { getUser } from "@/lib/auth";
import { redirect } from "next/navigation";
export default async function Home() {
  const user = await getUser();
  redirect(!user ? "/login" : user.status !== "APPROVED" ? "/pending" : user.role === "ADMIN" ? "/admin/users" : "/dashboard");
}
