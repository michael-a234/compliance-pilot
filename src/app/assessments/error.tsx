"use client";

import { WorkspaceShell } from "@/components/workspace-shell";

export default function AssessmentError({ reset }: { reset: () => void }) {
  return <WorkspaceShell customer organizationName="Assessments">
    <div className="card empty" role="alert">
      <h1>Unable to load assessments</h1><p>Check your connection and try again. If this continues, contact your workspace administrator.</p>
      <button className="button" onClick={reset}>Try again</button>
    </div>
  </WorkspaceShell>;
}
