import { logout } from "@/app/actions";
import type { User } from "@/lib/auth";
import { WorkspaceFrame } from "./workspace-frame";
import { WorkspaceIcon } from "./workspace-icon";
import "@fontsource/noto-sans-thai/400.css";
import "@fontsource/noto-sans-thai/500.css";
import "@fontsource/noto-sans-thai/600.css";
import "@fontsource/noto-sans-thai/700.css";
import "./workspace.css";

export function WorkspaceShell({ user, children }: { user: User; children: React.ReactNode }) {
  const dateLabel = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(new Date());
  const logoutControl = <form action={logout}><button className="app-logout-button" type="submit"><WorkspaceIcon name="logout" size={18} />ออกจากระบบ</button></form>;
  return <WorkspaceFrame user={{ name: user.name, email: user.email, role: user.role }} dateLabel={dateLabel} logoutControl={logoutControl}>{children}</WorkspaceFrame>;
}
