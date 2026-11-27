import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "บัญชี | Accounting Workspace", description: "ระบบสมาชิกและจัดการสิทธิ์เข้าใช้งาน" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body>{children}</body></html>;
}
