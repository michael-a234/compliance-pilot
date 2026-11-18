"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Menu, ShieldCheck, X } from "lucide-react";
import { navigation } from "@/lib/navigation";

export function Sidebar({ organizationName, role, email }: { organizationName: string; role?: string; email?: string }) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Link href="/" className="brand" aria-label="Compliance Pilot by Avero" onClick={() => setExpanded(false)}>
          <span className="brand-icon"><ShieldCheck size={21} /></span>
          <span className="brand-text">Compliance Pilot<span className="brand-attribution">by Avero</span></span>
        </Link>
        <button className="mobile-menu" aria-label={expanded ? "Close menu" : "Open menu"} aria-expanded={expanded} aria-controls="sidebar-content" onClick={() => setExpanded(!expanded)}>
          {expanded ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      <div id="sidebar-content" className={`sidebar-content ${expanded ? "expanded" : ""}`}>
        <div className="workspace">
          <Building2 size={17} />
          <div><strong>{organizationName}</strong><span>Organization workspace</span></div>
        </div>
        <nav aria-label="Workspace navigation">
          <p className="nav-label">Workspace</p>
          {navigation.filter(({ slug }) => slug !== "risk-assessments").map(({ slug, label, icon: Icon }) => {
            const href = slug ? `/${slug}` : "/dashboard";
            return <Link key={href} href={href} onClick={() => setExpanded(false)} aria-current={pathname === href || (slug === "assessments" && pathname === "/risk-assessments") ? "page" : undefined}>
              <Icon size={17} aria-hidden /> {label}
            </Link>;
          })}
        </nav>
        <div className="sidebar-footer">
          <span className="avatar">AC</span>
          <div><strong>{email ?? "Your account"}</strong><span>{role ?? "Signed in"}</span></div>
        </div>
      </div>
    </aside>
  );
}
