import { redirect } from "next/navigation";
import Link from "next/link";
import { requireWorkspace } from "@/lib/workspace";
import { WorkspaceShell } from "@/components/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { loadAssessmentAwsStatus, loadLatestScan, loadSecurityControls } from "@/lib/assessments/server";
import { scanChecks, verificationLabels } from "@/lib/assessments/types";
import { S3ScanForm } from "@/components/assessments/s3-scan-form";
import { protectionFlags, type ProtectionObservation } from "@/lib/aws/s3-evidence";
import { isS3PilotEnabled } from "@/lib/aws/s3-pilot";
import { AssessmentNavigation } from "@/components/assessment-navigation";

export const metadata = { title: "Assessments" };

function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" })}</time>;
}

function PublicAccessObservation({ observation }: { observation: ProtectionObservation }) {
  if (!observation.flags) {
    return <><p>{observation.state === "missing" ? "Configuration missing" : "Unable to verify"}
      {observation.error ? ` · ${observation.error.code.replaceAll("_", " ")}` : ""}</p>
      <ul>{protectionFlags.map((flag) => <li key={flag}>{flag} · Unknown</li>)}</ul></>;
  }
  return <ul>{protectionFlags.map((flag) => <li key={flag}>{flag} · {
    observation.flags?.[flag] === true ? "Enabled" : observation.flags?.[flag] === false ? "Disabled" : "Unknown"
  }</li>)}</ul>;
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
  const s3 = scan?.results.s3_public_access;
  const collectionEnabled = isS3PilotEnabled(organization.id);
  const canRunS3 = collectionEnabled && available && awsStatus === "connected" && ["owner", "admin"].includes(role);
  const integrationsUrl = `/integrations?organization=${organization.id}`;

  return <WorkspaceShell customer organizationName={organization.name} role={role} email={user.email}>
    <div className="page-intro"><div><h1>Assessments</h1><p>Automated security checks and SOC 2 evidence coverage for {organization.name}.</p></div></div>
    <AssessmentNavigation current="aws" organization={organization.id} />
    {memberships.length > 1 && <nav className="organization-links" aria-label="Choose organization">
      {memberships.map(({ organization: item }) => item && <Link className="button" key={item.id}
        href={`/assessments?organization=${item.id}`} aria-current={item.id === organization.id ? "page" : undefined}>{item.name}</Link>)}
    </nav>}
    <Card className="assessment-progress">
      <div><h2>AWS security assessment</h2>
        <Badge className={awsStatus === "connected" ? "status-implemented" : "status-partial"}>{awsStatus === "connected" ? "AWS connected" : awsStatus === "failed" ? "Connection needs attention" : awsStatus === "not_connected" ? "AWS disconnected" : "Connection unavailable"}</Badge>
        {awsStatus === "not_connected" && <p>Connect your AWS account to start automated security assessments.</p>}
        {awsStatus === "failed" && <p>Check your AWS connection before running another security assessment.</p>}
        {awsStatus === "connected" && !s3 && canRunS3 && <p>Your AWS account is connected. Run your first AWS S3 scan.</p>}
        {(!available || awsStatus === "unavailable" || awsStatus === null) && <p>Automated assessment setup is pending.</p>}
        {awsStatus === "connected" && !collectionEnabled && <p>AWS scan execution will be available after collection is enabled.</p>}
        {scan && <p>Last scan <Timestamp value={scan.completed_at} /></p>}
        {s3?.evidence && <Link href="#saved-s3-assessment">View saved automated assessment</Link>}
      </div>
      <div className="organization-links"><Link className="button" href={integrationsUrl}>Open integrations</Link>
        {canRunS3 && <S3ScanForm organization={organization.id} />}</div>
    </Card>
    {s3?.evidence && s3.evaluation && <section id="saved-s3-assessment"><Card className="assessment-control-preview">
      <CardHeader><h2>S3 Public Access Block evidence</h2><p>CC6.1 · AWS account {s3.evidence.awsAccountId}</p></CardHeader>
      <p>Collected <Timestamp value={s3.checked_at} /> · AWS S3 and S3 Control APIs</p>
      <p>Inventory {s3.evidence.inventory.state} · {s3.evidence.inventory.bucketsDiscovered} general-purpose bucket(s)</p>
      {s3.evidence.inventory.reason && <p>Coverage reason · {s3.evidence.inventory.reason.replaceAll("_", " ")}</p>}
      <details><summary>Account configuration · {s3.evaluation.account}</summary>
        <PublicAccessObservation observation={s3.evidence.account} />
      </details>
      {s3.evidence.buckets.map((bucket, index) => <details key={bucket.name}>
        <summary>{bucket.name} · {bucket.region ?? "Region unknown"} · {s3.evaluation?.buckets[index]?.result}</summary>
        <PublicAccessObservation observation={bucket.publicAccessBlock} />
      </details>)}
    </Card></section>}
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
