import Link from "next/link";
import { ClipboardCheck, ShieldCheck, CircleAlert, FileText, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireWorkspace } from "@/lib/workspace";
import { loadLatestScan } from "@/lib/assessments/server";
import { scanChecks, verificationLabels } from "@/lib/assessments/types";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { client, organization } = await requireWorkspace();
  const org = organization.id;
  const [{ scan, available }, evidence, drafts, documents] = await Promise.all([
    loadLatestScan(client, org),
    client.from("evidence").select("id, name, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(5),
    client.from("policies").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("status", "draft"),
    client.from("vendor_checklist_items").select("id", { count: "exact", head: true }).eq("organization_id", org)
      .eq("kind", "document").eq("required", true).is("storage_path", null),
  ]);
  if (evidence.error) throw new Error("Unable to load dashboard data.");
  const checks = scanChecks(scan);
  const completed = checks.filter(({ result }) => result);
  const passed = completed.filter(({ result }) => result?.status === "passed").length;
  const metrics = [
    { title: "Checks completed", value: completed.length, icon: ClipboardCheck, tone: "blue", href: "/assessments" },
    { title: "Checks passed", value: passed, icon: ShieldCheck, tone: "green", href: "/assessments" },
    { title: "AWS findings to review", value: completed.length - passed, icon: CircleAlert, tone: "amber", href: "/assessments" },
    { title: "Policy drafts", value: drafts.count ?? "—", icon: FileText, tone: "violet", href: "/policies" },
    { title: "Missing vendor documents", value: documents.count ?? "—", icon: Users, tone: "blue", href: "/vendors" },
  ];
  return <>
    <div className="page-intro"><div><h1>Overview</h1><p>SOC 2 Security readiness for {organization.name}.</p></div></div>
    <Card className="readiness">
      <div className="readiness-copy"><Badge className="framework-badge"><ShieldCheck size={14} /> SOC 2 · Security</Badge>
        <h2>Automated security assessment</h2>
        <p>{scan ? `Latest scan completed ${new Date(scan.completed_at).toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" })}.` : available ? "No automated assessment has run yet." : "Automated assessment setup is pending."}</p>
        <div className="organization-links"><Link className="button" href="/assessments">Open assessments</Link><Link className="button" href="/risk-assessments">Open risk assessments</Link></div>
      </div>
      <div className="gauge">
        <div><strong>{scan ? completed.length : "—"}</strong><span>Checks run</span></div>
      </div>
    </Card>
    <div className="metric-grid">
      {metrics.map(({ title, value, icon: Icon, tone, href }) => <Link href={href} key={title} className="metric-link">
        <Card className="metric"><span className={`icon-tile ${tone}`}><Icon size={17} /></span><h2>{title}</h2><strong>{value}</strong></Card>
      </Link>)}
    </div>
    <div className="dashboard-grid">
      <Card><CardHeader><h2>Assessment progress</h2></CardHeader>
        <p className="assessment-empty">{scan ? `${completed.length} of ${checks.length} AWS checks ran in the latest scan.` : "Progress will appear after the first automated scan."}</p>
      </Card>
      <Card><CardHeader><h2>Recent assessment activity</h2></CardHeader>
        {completed.length ? <ul className="record-list">{completed.map(({ id, title, result }) => <li key={id}>
          <div><strong>{title}</strong><p>{verificationLabels[result?.status ?? "not_checked"]}</p></div>
        </li>)}</ul> : <p className="assessment-empty">No automated assessment activity yet.</p>}
      </Card>
    </div>
      <Card className="evidence-card"><CardHeader><h2>Recent uploaded evidence</h2></CardHeader>
        {evidence.data?.length ? <ul className="record-list">{evidence.data.map((item) => <li key={item.id}>
          <span className="icon-tile blue"><FileText size={16} /></span><strong>{item.name}</strong>
          <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("en-US", { timeZone: "UTC" })}</time>
        </li>)}</ul> : <p className="assessment-empty">No evidence uploaded yet.</p>}
      </Card>
  </>;
}
