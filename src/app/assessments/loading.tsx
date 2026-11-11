import { WorkspaceShell } from "@/components/workspace-shell";

export default function AssessmentLoading() {
  return <WorkspaceShell customer organizationName="Assessments">
    <div className="card empty" role="status"><h1>Assessments</h1><p>Loading your assessment workspace…</p></div>
  </WorkspaceShell>;
}
