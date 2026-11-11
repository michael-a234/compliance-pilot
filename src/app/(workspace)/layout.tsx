import { WorkspaceShell } from "@/components/workspace-shell";
import { requireWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { organization, role, user } = await requireWorkspace();
  return <WorkspaceShell customer organizationName={organization.name} role={role} email={user.email}>{children}</WorkspaceShell>;
}
