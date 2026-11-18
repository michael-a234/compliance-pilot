import Link from "next/link";
import { ArrowRight, CalendarDays, Check, CircleAlert, ClipboardCheck, FileText, ListChecks, ShieldAlert, ShieldCheck, TrendingUp } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressChart } from "@/components/dashboard/progress";
import { activity, controls, evidence, progress, risks, tasks } from "@/lib/demo";

export default function Overview() {
  const assessed = controls.reduce((total, control) => total + control.assessed, 0);
  const implemented = controls.reduce((total, control) => total + control.implemented, 0);
  const readiness = Math.round(100 * implemented / assessed);
  const change = readiness - progress[progress.length - 2].score;
  const metrics = [
    { title: "Controls assessed", value: assessed, detail: "Across 8 Security criteria", icon: ClipboardCheck, tone: "blue", href: "/demo/assessments" },
    { title: "Implemented controls", value: implemented, detail: "Controls marked implemented", icon: ShieldCheck, tone: "green", href: "/demo/assessments" },
    { title: "Requiring attention", value: assessed - implemented, detail: "Controls with identified gaps", icon: CircleAlert, tone: "amber", href: "/demo/assessments" },
    { title: "Open risks", value: risks.length, detail: "Includes risks in progress", icon: ShieldAlert, tone: "red", href: "/demo/risk-assessments" },
    { title: "Remediation tasks", value: tasks.length, detail: "Outstanding action items", icon: ListChecks, tone: "violet", href: "/demo/risk-assessments#remediation" },
  ];

  return <>
    <div className="page-intro">
      <div><h1>Overview</h1><p>Track your SOC 2 Security readiness and review what needs attention.</p></div>
      <span className="date-label"><CalendarDays size={16} /> October 2026 snapshot</span>
    </div>
    <Card className="readiness">
      <div className="readiness-copy">
        <Badge className="framework-badge"><ShieldCheck size={14} /> SOC 2 · Security</Badge>
        <h2>Overall readiness</h2>
        <p>{implemented} of {assessed} assessed controls are implemented in this demo.</p>
        <span className="delta"><TrendingUp size={15} /> +{change} pts vs. September</span>
      </div>
      <div className="gauge">
        <svg className="gauge-ring" viewBox="0 0 122 122" aria-hidden="true">
          <circle cx="61" cy="61" r="55" />
          <circle className="gauge-progress" cx="61" cy="61" r="55" pathLength="100"
            strokeDasharray={`${readiness} 100`} transform="rotate(-90 61 61)" />
        </svg>
        <div><strong>{readiness}%</strong><span>Readiness</span></div>
      </div>
    </Card>
    <div className="metric-grid">
      {metrics.map(({ title, value, detail, icon: Icon, tone, href }) => <Link href={href} key={title} className="metric-link">
        <Card className="metric">
          <span className={`icon-tile ${tone}`}><Icon size={17} /></span>
          <h2>{title}</h2><strong>{value}</strong><p>{detail}</p>
        </Card>
      </Link>)}
    </div>
    <div className="dashboard-grid">
      <ProgressChart />
      <Card>
        <CardHeader><div><h2>Recent assessment activity</h2><p>Latest updates to demo controls</p></div></CardHeader>
        <ul className="record-list">
          {activity.map(({ title, detail, date, tone }) => <li key={title}>
            <span className={`icon-tile ${tone}`}>{tone === "amber" ? <CircleAlert size={16} /> : <Check size={16} />}</span>
            <div><strong>{title}</strong><p>{detail}</p></div><time>{date}</time>
          </li>)}
        </ul>
        <Link className="card-link" href="/demo/assessments">View assessments <ArrowRight size={15} /></Link>
      </Card>
    </div>
    <Card className="evidence-card">
      <CardHeader><div><h2>Recent uploaded evidence</h2><p>Sample evidence recorded for this workspace</p></div></CardHeader>
      <ul className="record-list">
        {evidence.map(({ title, detail, date, tone }) => <li key={title}>
          <span className={`icon-tile ${tone}`}><FileText size={16} /></span>
          <div><strong>{title}</strong><p>{detail}</p></div><time>{date}</time>
        </li>)}
      </ul>
    </Card>
    <p className="readiness-note">Demo data for selected Security Common Criteria. The readiness score measures control implementation for planning purposes.</p>
  </>;
}
