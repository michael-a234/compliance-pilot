import Link from "next/link";
import { notFound } from "next/navigation";
import { AssessmentNavigation } from "@/components/assessment-navigation";
import { ArrowLeft, FileText, Plug } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DemoAssessment } from "@/components/assessments/demo";
import { navigation } from "@/lib/navigation";
import { company, policies, risks, tasks, vendors } from "@/lib/demo";

export function generateStaticParams() {
  return navigation.filter(({ slug }) => slug).map(({ slug }) => ({ section: slug }));
}

export async function generateMetadata({ params }: PageProps<"/demo/[section]">) {
  const { section } = await params;
  return { title: navigation.find(({ slug }) => slug === section)?.label };
}

function Table({ title, columns, rows }: { title: string; columns: string[]; rows: (string | number)[][] }) {
  return <Card>
    <CardHeader><h2>{title}</h2></CardHeader>
    <div className="table-wrap">
      <table aria-label={title}>
        <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{rows.map(([label, ...values]) => <tr key={label}>
          <th scope="row">{label}</th>
          {values.map((value, index) => <td key={columns[index + 1]}>{value}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </Card>;
}

const descriptions: Record<string, string> = {
  "company-profile": "Organization details and the scope of the demo assessment.",
  assessments: "Review the controls evaluated against selected SOC 2 Security criteria.",
  policies: "Review the sample security policy inventory.",
  "risk-assessments": "Review identified risks and outstanding remediation work.",
  vendors: "Review third-party services and their latest risk review status.",
  reports: "Review the availability of readiness reports for this workspace.",
  settings: "View demo workspace settings and subscription status.",
};

export default async function SectionPage({ params }: PageProps<"/demo/[section]">) {
  const { section } = await params;
  const item = navigation.find(({ slug }) => slug && slug === section);
  if (!item) notFound();

  if (section === "assessments") return <DemoAssessment />;
  return <>
    <Link className="back-link" href="/demo"><ArrowLeft size={16} /> Overview</Link>
    <div className="page-intro"><div><h1>{item.label}</h1><p>{descriptions[section]}</p></div></div>
    {section === "risk-assessments" && <AssessmentNavigation current="risk" demo />}
    {section === "company-profile" && <Card>
      <CardHeader><h2>Organization details</h2></CardHeader>
      <dl className="details">
        {[["Company", company.name], ["Industry", company.industry], ["Company size", company.size], ["Assessment scope", company.scope], ["Compliance lead", company.owner]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </Card>}
    {section === "policies" && <Table title="Policy inventory" columns={["Policy", "Owner", "Status"]} rows={policies} />}
    {section === "risk-assessments" && <div className="stack">
      <Table title="Open risks" columns={["Risk", "Impact", "Owner", "Status"]} rows={risks.map(({ name, impact, owner, status }) => [name, impact, owner, status])} />
      <Card id="remediation"><CardHeader><h2>Outstanding remediation tasks</h2></CardHeader>
        <ul className="record-list task-list">{tasks.map((task) => <li key={task}><strong>{task}</strong><Badge>Open</Badge></li>)}</ul>
      </Card>
    </div>}
    {section === "vendors" && <Table title="Vendor inventory" columns={["Vendor", "Service", "Criticality", "Review status"]} rows={vendors} />}
    {section === "integrations" && <Card className="empty"><h2>AWS connections</h2><p>Sign in to manage your organization’s connection.</p><Link className="button" href="/sign-in">Sign in</Link></Card>}
    {section === "reports" && <Card className="empty">
      <span className="icon-tile blue"><FileText size={20} /></span>
      <h2>No reports generated</h2><p>Readiness report exports are planned for a later phase.</p>
    </Card>}
    {section === "settings" && <Card className="empty">
      <span className="icon-tile blue"><Plug size={20} /></span>
      <h2>Demo workspace</h2><p>Subscription billing is planned for a later phase.</p>
      <Link className="button" href="/sign-in">Account sign-in</Link>
    </Card>}
  </>;
}
