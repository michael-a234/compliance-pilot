"use client";

import { WorkspaceShell } from "@/components/workspace-shell";

export default function IntegrationsError({ reset }: { reset: () => void }) {
  return <WorkspaceShell customer organizationName="Integrations">
    <div className="card empty" role="alert"><h1>Unable to load integrations</h1>
      <button className="button" onClick={reset}>Try again</button>
    </div>
  </WorkspaceShell>;
}
