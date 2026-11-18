import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { loadReadinessReport } from "@/lib/reports/server";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const { client, organization } = await requireWorkspace();
  const report = await loadReadinessReport(client, organization);
  return <div className="stack">
    <div className="page-intro"><div><h1>Reports</h1><p>Saved SOC 2 readiness information for {organization.name}.</p></div></div>
    <Card><CardHeader><h2>SOC 2 readiness report</h2><p>A shareable summary of your workspace’s saved evidence.</p></CardHeader>
      <div className="card-body stack"><p>Includes the latest AWS assessment and collection details, policy versions and approval status, risk checklist scores and mitigation, and vendor document deadlines.</p>
        <dl className="details"><div><dt>Latest AWS assessment</dt><dd>{report.scan ? new Date(report.scan.completed_at).toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" }) : "No saved scan"}</dd></div>
          <div><dt>Policy versions</dt><dd>{report.policies.length}</dd></div><div><dt>Risk checklist runs</dt><dd>{report.risks.length}</dd></div><div><dt>Vendors</dt><dd>{report.vendors.length}</dd></div></dl>
        <a className="button primary" href="/reports/download" download>Download readiness report (HTML)</a>
        <p>Open the downloaded report in your browser to print or save as PDF. The report is generated from saved records when you download it.</p>
        <p className="status-note">Preliminary readiness information, not a SOC 2 audit or certification. Unknown evidence and unperformed checks stay clearly marked.</p>
      </div>
    </Card>
  </div>;
}
