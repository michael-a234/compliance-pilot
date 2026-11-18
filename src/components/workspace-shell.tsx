import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Badge } from "@/components/ui/badge";

export function WorkspaceShell({ children, organizationName, role, email }: {
  children: React.ReactNode;
  organizationName: string;
  role?: string;
  email?: string;
}) {
  return <div className="shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <Sidebar organizationName={organizationName} role={role} email={email} />
    <div className="workspace-main">
      <header className="topbar">
        <span className="topbar-title">Workspace <span>/</span> {organizationName}</span>
        <div className="flex items-center gap-3">
          <Badge><ShieldCheck size={13} /> Organization workspace</Badge>
          <Link className="button button-small" href="/sign-in">Account</Link>
        </div>
      </header>
      <main id="main" className="page">{children}</main>
    </div>
  </div>;
}
