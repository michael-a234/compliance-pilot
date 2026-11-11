import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/workspace";
import Link from "next/link";
import { WorkspaceShell } from "@/components/workspace-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { ControlForm, CreateAssessmentForm } from "@/components/assessments/forms";
import { loadAssessmentWorkspace } from "@/lib/assessments/server";
import { assessmentUrl } from "@/lib/assessments/types";

export const metadata = { title: "Assessments" };

function EmptyWorkspace({ title, children }: { title: string; children: React.ReactNode }) {
  return <WorkspaceShell customer organizationName="Assessment workspace">
    <div className="page-intro"><div><h1>Assessments</h1><p>Preliminary SOC 2 Security readiness assessments.</p></div></div>
    <Card className="empty"><h2>{title}</h2>{children}</Card>
  </WorkspaceShell>;
}

export default async function AssessmentsPage({ searchParams }: PageProps<"/assessments">) {
  const params = await searchParams;
  if (params.demo === "1") redirect("/demo/assessments");
  const { user, organization: defaultOrganization } = await requireWorkspace();
  const organizationId = typeof params.organization === "string" ? params.organization : undefined;
  const assessmentId = typeof params.assessment === "string" ? params.assessment : undefined;
  const workspace = await loadAssessmentWorkspace(organizationId ?? defaultOrganization.id, assessmentId);
  if (workspace.kind === "guest") redirect("/sign-in");
  if (workspace.kind === "no-membership") {
    return <EmptyWorkspace title="Join an organization to begin">
      <p>Your account has no organization membership. Ask your workspace administrator to add you to the organization.</p>
      <Link className="button" href="/sign-in">Your account</Link>
    </EmptyWorkspace>;
  }
  if (workspace.kind === "unavailable") {
    return <EmptyWorkspace title="Workspace or assessment unavailable">
      <p>Choose an organization and assessment that your account can access.</p>
      <Link className="button" href="/assessments">Open your workspace</Link>
    </EmptyWorkspace>;
  }
  const { organization, organizations, membership, controls, assessments, assessment, findings } = workspace;
  const readOnly = membership.role === "viewer";
  const reviewed = controls.filter((control) => {
    const finding = findings.find(({ control_id }) => control_id === control.id);
    return finding && finding.status !== "not_assessed";
  }).length;
  const percent = Math.round(reviewed / controls.length * 100);

  return <WorkspaceShell customer organizationName={organization.name} role={membership.role} email={user.email}>
    <div className="page-intro"><div><h1>Assessments</h1><p>Preliminary SOC 2 Security readiness assessments for {organization.name}.</p></div></div>
    {organizations.length > 1 && <nav className="organization-links" aria-label="Choose organization">
      {organizations.map((item) => <Link className="button" key={item.id} href={assessmentUrl(item.id)} aria-current={item.id === organization.id ? "page" : undefined}>{item.name}</Link>)}
    </nav>}
    <div className="assessment-notice">
      <p>Statuses are manual assessments recorded by your team for readiness planning. “Compliant” is self-reported. Automated evidence verification is a future capability.</p>
    </div>
    {readOnly && <p className="assessment-notice" role="status">You have viewer access. A member or administrator can create and save assessments.</p>}
    <div className="assessment-toolbar">
      <Card>
        <CardHeader><h2>{assessment ? "Resume an assessment" : "Your first assessment"}</h2></CardHeader>
        {assessments.length ? <form method="get" className="assessment-picker">
          <input type="hidden" name="organization" value={organization.id} />
          <label htmlFor="assessment-picker">Saved assessment</label>
          <select id="assessment-picker" name="assessment" defaultValue={assessment?.id}>
            {assessments.map((item) => <option value={item.id} key={item.id}>{item.name} · {new Date(item.created_at).toLocaleDateString("en-US", { timeZone: "UTC" })}</option>)}
          </select>
          <button className="button" type="submit">Open assessment</button>
        </form> : <p className="assessment-empty">No assessments yet. {readOnly ? "Ask a member or administrator to create one." : "Create an assessment to review the eight starter controls."}</p>}
      </Card>
      {!readOnly && <Card>
        <CardHeader><h2>Create an assessment</h2></CardHeader>
        <CreateAssessmentForm organizationId={organization.id} />
      </Card>}
    </div>
    {assessment && <>
      <Card className="assessment-progress">
        <div><h2>{assessment.name}</h2><p>{reviewed} of {controls.length} controls reviewed · {percent}% assessment progress</p></div>
        <progress value={reviewed} max={controls.length} aria-label="Controls reviewed">{percent}%</progress>
      </Card>
      <div className="assessment-controls">
        {controls.map((control) => <ControlForm key={`${assessment.id}-${control.id}`} organizationId={organization.id} assessmentId={assessment.id}
          control={control} finding={findings.find(({ control_id }) => control_id === control.id)} readOnly={readOnly} />)}
      </div>
    </>}
    {!assessment && <Card className="assessment-control-preview">
      <CardHeader><h2>The eight starter controls</h2></CardHeader>
      <ul className="record-list">{controls.map((control) => <li key={control.id}>
        <div><strong>{control.code} · {control.title}</strong><p>{control.description}</p></div>
      </li>)}</ul>
    </Card>}
  </WorkspaceShell>;
}
