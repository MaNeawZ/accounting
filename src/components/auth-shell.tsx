import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";
export function AuthShell({ children }: { children: React.ReactNode }) {
  return <main className="auth-layout"><aside className="brand-panel">
    <Link className="brand" href="/"><span className="brand-icon">บ</span> บัญชี<span className="brand-en">ACCOUNTING</span></Link>
    <div className="brand-story"><span className="eyebrow light">YOUR WORKSPACE, CONNECTED</span><h1>เริ่มต้นงานที่ดี<br />ด้วยระบบที่วางใจ</h1><p>พื้นที่ทำงานสำหรับทีมของคุณ<br />จัดการการเข้าถึงอย่างเป็นระเบียบและปลอดภัย</p>
      <div className="illustration" aria-hidden="true"><div className="mock-header"><i /> WORKSPACE <span>✓</span></div><div className="mock-line wide" /><div className="mock-line" /><div className="mock-stats"><div><small>TEAM ACCESS</small><strong>พร้อมทำงาน</strong><span className="mock-bar" /></div><div className="mock-check">✓</div></div><div className="mock-person"><span>ก</span><div>สมาชิกในทีม<small>ได้รับการอนุมัติแล้ว</small></div><b>✓</b></div></div>
    </div><p className="brand-footer">ทุกการเข้าถึง อยู่ในการดูแลของคุณ</p></aside>
    <section className="auth-main"><div className="auth-top">ACCOUNTING WORKSPACE <span className="auth-top-actions">พื้นที่สำหรับทีม <ThemeToggle /></span></div><div className="auth-content">{children}</div><footer>© {new Date().getFullYear()} Accounting Workspace</footer></section></main>;
}
