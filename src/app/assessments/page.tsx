import { redirect } from "next/navigation";
import Link from "next/link";
import { requireWorkspace } from "@/lib/workspace";
import { WorkspaceShell } from "@/components/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { loadAssessmentAwsStatus, loadLatestScan, loadSecurityControls } from "@/lib/assessments/server";
import { scanChecks, verificationLabels } from "@/lib/assessments/types";

export const metadata = { title: "Assessments" };

function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" })}</time>;
}

export default async function AssessmentsPage({ searchParams }: PageProps<"/assessments">) {
  const params = await searchParams;
  if (params.demo === "1") redirect("/demo/assessments");

  const { client, user, memberships, organization: defaultOrganization } = await requireWorkspace();
  const selectedId = typeof params.organization === "string" ? params.organization : defaultOrganization.id;
  const membership = memberships.find(({ organization }) => organization?.id === selectedId);
  if (!membership?.organization) return <WorkspaceShell customer organizationName="Assessment workspace">
    <Card className="empty"><h1>Workspace unavailable</h1><p>Choose an organization your account can access.</p>
      <Link className="button" href="/assessments">Open your workspace</Link>
    </Card>
  </WorkspaceShell>;

  const { organization, role } = membership;
  const [controls, { scan, available }, awsStatus] = await Promise.all([
    loadSecurityControls(client), loadLatestScan(client, organization.id), loadAssessmentAwsStatus(client, organization.id),
  ]);
  const checks = scanChecks(scan);
  const completed = checks.filter(({ result }) => result);
  const integrationsUrl = `/integrations?organization=${organization.id}`;

  return <WorkspaceShell customer organizationName={organization.name} role={role} email={user.email}>
    <div className="page-intro"><div><h1>Assessments</h1><p>Automated security checks and SOC 2 evidence coverage for {organization.name}.</p></div></div>
    {memberships.length > 1 && <nav className="organization-links" aria-label="Choose organization">
      {memberships.map(({ organization: item }) => item && <Link className="button" key={item.id}
        href={`/assessments?organization=${item.id}`} aria-current={item.id === organization.id ? "page" : undefined}>{item.name}</Link>)}
    </nav>}
    <Card className="assessment-progress">
      <div><h2>AWS security assessment</h2>
        {awsStatus === "not_connected" && <p>Connect your AWS account to start automated security assessments.</p>}
        {awsStatus === "failed" && <p>Check your AWS connection before running another security assessment.</p>}
        {awsStatus === "connected" && !scan && <p>Your AWS account is connected. Run your first security assessment.</p>}
        {(!available || awsStatus === "unavailable" || awsStatus === null) && <p>Automated assessment setup is pending.</p>}
        {awsStatus === "connected" && <p>AWS scan execution will be available after collection is enabled.</p>}
        {scan && <p>Last scan <Timestamp value={scan.completed_at} /></p>}
      </div>
      {(awsStatus === "not_connected" || awsStatus === "failed") && <Link className="button" href={integrationsUrl}>Open integrations</Link>}
    </Card>
    {scan && <div className="metric-grid">
      <Card className="metric"><h2>Checks completed</h2><strong>{completed.length}</strong></Card>
      {(["passed", "failed", "unable_to_verify"] as const).map((status) => <Card key={status} className="metric">
        <h2>{verificationLabels[status]}</h2><strong>{completed.filter(({ result }) => result?.status === status).length}</strong>
      </Card>)}
    </div>}
    <Card className="assessment-control-preview">
      <CardHeader><h2>AWS technical checks</h2><p>Check results cover specific settings. Overall control readiness also depends on organizational evidence.</p></CardHeader>
      <ul className="record-list">{checks.map(({ id, title, source, criterion, result }) => <li key={id}>
        <div><strong>{title}</strong><p>{source} · {criterion}</p>
          {result && <><p>Last checked <Timestamp value={result.checked_at} /></p><p>{result.finding}</p>
            {result.remediation && <p><strong>Recommended action</strong> {result.remediation}</p>}
          </>}
        </div>
        <Badge>{verificationLabels[result?.status ?? "not_checked"]}</Badge>
      </li>)}</ul>
    </Card>
    <Card className="assessment-control-preview">
      <CardHeader><h2>SOC 2 starter controls</h2><p>All eight controls require organizational review.</p></CardHeader>
      <ul className="record-list">{controls.map((control) => {
        const check = checks.find((item) => "control" in item && item.control === control.code);
        return <li key={control.id}><div><strong>{control.code} · {control.title}</strong><p>{control.criterion} · {control.description}</p>
          {check && <p>Related technical check · {check.title} · {verificationLabels[check.result?.status ?? "not_checked"]}</p>}
        </div><Badge>{check ? "Organizational review required" : verificationLabels.not_automatable}</Badge></li>;
      })}</ul>
    </Card>
  </WorkspaceShell>;
}
