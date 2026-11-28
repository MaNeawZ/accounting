import type { Metadata } from "next";
import "./globals.css";
import "./theme.css";
export const metadata: Metadata = { title: "บัญชี | Accounting Workspace", description: "ระบบสมาชิกและจัดการสิทธิ์เข้าใช้งาน" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem("accounting-theme")==="dark"?"dark":"light"}catch{document.documentElement.dataset.theme="light"}` }} /></head><body>{children}</body></html>;
}
