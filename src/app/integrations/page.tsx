import { requireWorkspace } from "@/lib/workspace";
import Link from "next/link";
import { Cloud } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AwsConnectionForm } from "@/components/aws/connection-form";
import { awsAdminAccess, awsConnectionStore, IntegrationError, readAwsConnection, type AwsConnection } from "@/lib/aws/connections";
import { AwsVerificationError, getAwsConfig, organizationExternalId } from "@/lib/aws/sts";
import { verifyRuntimeForOrganization } from "@/lib/aws/broker-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "Integrations" };

function TrustInstructions({ setup }: { setup?: { principal: string; externalId: string } }) {
  const policy = setup && JSON.stringify({
    Version: "2012-10-17",
    Statement: [{
      Effect: "Allow",
      Principal: { AWS: setup.principal },
      Action: "sts:AssumeRole",
      Condition: { StringEquals: { "sts:ExternalId": setup.externalId } },
    }],
  }, null, 2);
  return <details className="card aws-instructions">
    <summary>Set up the AWS IAM role</summary>
    <p>An IAM role lets AWS grant Avero a temporary session in your account. The trust policy controls who can assume it.</p>
    <ol>
      <li>In your AWS account, open IAM → Roles → Create role.</li>
      <li>Choose Custom trust policy and paste the generated trust policy. The role gives Avero temporary access. The external ID ties the request to this organization.</li>
      <li>Continue without attaching permission policies. The connection check only reads the identity of the temporary session.</li>
      <li>Name the role, create it, then open the role details and copy its ARN into the connection form.</li>
    </ol>
    {policy ? <pre>{policy}</pre> : <p>The trust policy will appear after Avero verifies its runtime role and connection storage is ready.</p>}
  </details>;
}

export default async function IntegrationsPage({ searchParams }: PageProps<"/integrations">) {
  const { user, organization: currentOrganization } = await requireWorkspace();
  const params = await searchParams;
  const access = await awsAdminAccess(true);
  const organizations = access?.organizations ?? [];
  const organization = typeof params.organization === "string"
    ? organizations.find(({ id }) => id === params.organization) : organizations[0];
  let connection: AwsConnection | null = null;
  let setupMessage = "";
  let instructions: { principal: string; externalId: string } | undefined;
  if (organization && access) {
    const store = awsConnectionStore();
    const config = getAwsConfig();
    try {
      if (!store) throw new IntegrationError("Avero must configure secure connection storage before AWS setup is available.");
      connection = await readAwsConnection(store, access.userId, organization.id);
      if (!config) throw new IntegrationError("Avero must configure and verify its AWS runtime role before AWS setup is available.");
      await verifyRuntimeForOrganization(config, organization.id);
      instructions = { principal: config.principal.arn, externalId: organizationExternalId(config, organization.id) };
    } catch (error) {
      setupMessage = error instanceof IntegrationError || error instanceof AwsVerificationError
        ? error.message : "Unable to load AWS setup. Try again.";
    }
  }
  const status = connection?.status === "connected" ? "Connected" : connection?.status === "failed" ? "Connection failed" : "Not connected";

  return <WorkspaceShell customer organizationName={organization?.name ?? currentOrganization.name} email={user.email}>
    <div className="page-intro"><div><h1>Integrations</h1><p>Connect an AWS account to your organization.</p></div></div>
    {organizations.length > 1 && <nav className="organization-links" aria-label="Choose organization">
      {organizations.map(({ id, name }) => <Link key={id} className="button" href={`/integrations?organization=${id}`}
        aria-current={id === organization?.id ? "page" : undefined}>{name}</Link>)}
    </nav>}
    <Card>
      <CardHeader>
        <div className="aws-heading"><Cloud size={20} aria-hidden /><h2>Amazon Web Services</h2></div>
        <Badge className={connection?.status === "connected" ? "status-implemented" : connection?.status === "failed" ? "status-missing" : undefined}>{status}</Badge>
      </CardHeader>
      {!access ? <div className="aws-content"><p>Sign in as an organization owner or administrator to manage AWS connections.</p>
        <Link className="button" href="/sign-in">Sign in</Link></div>
        : !organization ? <div className="aws-content"><p>Choose an organization where you are an owner or administrator.</p>
          {organizations.length > 0 && <Link className="button" href="/integrations">Open your integrations</Link>}</div>
          : <>
            {connection && <dl className="details">
              <div><dt>AWS account ID</dt><dd>{connection.account_id}</dd></div>
              <div><dt>Last successful check</dt><dd><time dateTime={connection.last_success_at}>
                {new Date(connection.last_success_at).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC
              </time></dd></div>
            </dl>}
            {setupMessage && <p className="aws-content" role="status">{setupMessage}</p>}
            {(instructions || connection) && <AwsConnectionForm key={organization.id} organization={organization.id}
              revision={connection?.revision ?? ""} ready={!!instructions} />}
          </>}
    </Card>
    {organization && <TrustInstructions setup={instructions} />}
  </WorkspaceShell>;
}
