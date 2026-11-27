import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/components/auth-form";
import { getUser } from "@/lib/auth";
import { redirect } from "next/navigation";
export default async function RegisterPage() {
  if (await getUser()) redirect("/");
  return <AuthShell><AuthForm mode="register" /></AuthShell>;
}
