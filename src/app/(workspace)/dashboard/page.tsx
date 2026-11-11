import Link from "next/link";
import { ClipboardCheck, ShieldCheck, CircleAlert, ShieldAlert, ListChecks, FileText } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireWorkspace } from "@/lib/workspace";
import { statusLabel, type AssessmentStatus } from "@/lib/assessments/types";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { client, organization } = await requireWorkspace();
  const org = organization.id;
  const [assessment, evidence, risks, tasks] = await Promise.all([
    client.from("assessments").select("id, name, frameworks!inner(code)").eq("organization_id", org)
      .eq("frameworks.code", "SOC2-SECURITY").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("evidence").select("id, name, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(5),
    client.from("risks").select("id", { count: "exact", head: true }).eq("organization_id", org).in("status", ["open", "in_progress"]),
    client.from("remediation_tasks").select("id", { count: "exact", head: true }).eq("organization_id", org).in("status", ["open", "in_progress"]),
  ]);
  if (assessment.error || evidence.error || risks.error || tasks.error) throw new Error("Unable to load dashboard data.");
  const reviews = assessment.data ? await client.from("assessment_findings").select("id, status, updated_at, controls(code, title)")
    .eq("organization_id", org).eq("assessment_id", assessment.data.id)
    .order("updated_at", { ascending: false }).returns<{ id: string; status: AssessmentStatus; updated_at: string; controls: { code: string; title: string } | null }[]>() : null;
  if (reviews?.error) throw new Error("Unable to load assessment findings.");
  const findings = reviews?.data ?? [];
  const assessed = findings.filter(({ status }) => !["not_assessed", "not_applicable"].includes(status)).length;
  const implemented = findings.filter(({ status }) => status === "implemented").length;
  const percent = assessed ? Math.round(100 * implemented / assessed) : null;
  const metrics = [
    { title: "Controls assessed", value: assessed, icon: ClipboardCheck, tone: "blue", href: "/assessments" },
    { title: "Compliant controls", value: implemented, icon: ShieldCheck, tone: "green", href: "/assessments" },
    { title: "Requiring attention", value: assessed - implemented, icon: CircleAlert, tone: "amber", href: "/assessments" },
    { title: "Open risks", value: risks.count ?? 0, icon: ShieldAlert, tone: "red", href: "/risk-register" },
    { title: "Remediation tasks", value: tasks.count ?? 0, icon: ListChecks, tone: "violet", href: "/risk-register" },
  ];
  return <>
    <div className="page-intro"><div><h1>Overview</h1><p>SOC 2 Security readiness for {organization.name}.</p></div></div>
    <Card className="readiness">
      <div className="readiness-copy"><Badge className="framework-badge"><ShieldCheck size={14} /> SOC 2 · Security</Badge>
        <h2>Overall readiness</h2>
        <p>{percent === null ? "Save your first control review to see readiness." : `${implemented} of ${assessed} reviewed controls marked compliant in ${assessment.data?.name}. Manual assessment.`}</p>
        <Link className="button" href="/assessments">{assessment.data ? "Open assessment" : "Start an assessment"}</Link>
      </div>
      <div className="gauge" style={{ background: `conic-gradient(#3971f4 ${percent ?? 0}%, #dfe8fc 0)` }}>
        <div><strong>{percent === null ? "—" : `${percent}%`}</strong><span>Readiness</span></div>
      </div>
    </Card>
    <div className="metric-grid">
      {metrics.map(({ title, value, icon: Icon, tone, href }) => <Link href={href} key={title} className="metric-link">
        <Card className="metric"><span className={`icon-tile ${tone}`}><Icon size={17} /></span><h2>{title}</h2><strong>{value}</strong></Card>
      </Link>)}
    </div>
    <div className="dashboard-grid">
      <Card><CardHeader><h2>Compliance progress</h2></CardHeader>
        <p className="assessment-empty">{assessed ? `${assessed} controls reviewed in the latest assessment.` : "Progress will appear after your first saved control review."}</p>
      </Card>
      <Card><CardHeader><h2>Recent assessment activity</h2></CardHeader>
        {findings.length ? <ul className="record-list">{findings.slice(0, 5).map((finding) => <li key={finding.id}>
          <div><strong>{finding.controls?.code} {finding.controls?.title}</strong><p>{statusLabel(finding.status)}</p></div>
        </li>)}</ul> : <p className="assessment-empty">No control reviews saved yet.</p>}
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
