import Link from "next/link";
import { FlaskConical, ShieldCheck } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Badge } from "@/components/ui/badge";

export function WorkspaceShell({ children, organizationName = "Northstar Labs", customer = false, role, email }: {
  children: React.ReactNode;
  organizationName?: string;
  customer?: boolean;
  role?: string;
  email?: string;
}) {
  return <div className="shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <Sidebar organizationName={organizationName} customer={customer} role={role} email={email} />
    <div className="workspace-main">
      <header className="topbar">
        <span className="topbar-title">Workspace <span>/</span> {organizationName}</span>
        <div className="flex items-center gap-3">
          {customer ? <>
            <Badge><ShieldCheck size={13} /> Organization workspace</Badge>
            <Link className="card-link workspace-demo-link" href="/demo">View demo</Link>
          </> : <Badge className="demo-badge"><FlaskConical size={13} /> Demo workspace</Badge>}
          <Link className="button button-small" href="/sign-in">{customer ? "Account" : "Sign in"}</Link>
        </div>
      </header>
      <main id="main" className="page">{children}</main>
    </div>
  </div>;
}
