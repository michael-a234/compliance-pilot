"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/assessments/types";
import { AwsVerificationError, getAwsConfig, organizationExternalId } from "@/lib/aws/sts";
import { verifyOrganizationAwsConnection } from "@/lib/aws/broker-client";
import { IntegrationError, awsConnectionStore, readAwsConnection, requireAwsAdmin } from "@/lib/aws/connections";

export type ConnectionFeedback = { status: "idle" | "success" | "failed"; message: string };

export async function manageAwsConnection(_previous: ConnectionFeedback, form: FormData): Promise<ConnectionFeedback> {
  try {
    const organization = form.get("organization");
    const operation = form.get("operation");
    const revision = form.get("revision");
    if (typeof organization !== "string" || typeof revision !== "string" || (revision && !isUuid(revision))
      || !["test", "save", "recheck", "disconnect"].some((option) => option === operation)) {
      throw new IntegrationError("Reload Integrations and try again.");
    }

    const actor = await requireAwsAdmin(organization);
    const store = awsConnectionStore();
    if (!store) throw new IntegrationError("Avero must configure secure AWS connection storage first.");
    const existing = await readAwsConnection(store, actor, organization);
    if ((existing?.revision ?? "") !== revision) {
      throw new IntegrationError("The connection changed. Reload Integrations before trying again.");
    }

    const persist = async (change: "connect" | "failed" | "disconnect", roleArn: string | null = null) => {
      const result = await store.rpc("write_aws_connection", {
        p_actor: actor, p_organization: organization, p_revision: revision || null,
        p_operation: change, p_role_arn: roleArn,
      });
      if (result.error?.code === "42501") throw new IntegrationError("Your organization administrator access changed. Sign in and try again.");
      if (result.error) throw new IntegrationError("Unable to save the connection change. Reload Integrations and try again.");
      if (result.data !== true) throw new IntegrationError("The connection changed during this check. Reload Integrations and try again.");
      revalidatePath("/integrations");
    };

    if (operation === "disconnect") {
      if (!existing) throw new IntegrationError("There is no saved AWS connection.");
      await persist("disconnect");
      return { status: "success", message: "AWS account disconnected." };
    }

    const config = getAwsConfig();
    if (!config) throw new IntegrationError("Avero must configure its AWS runtime role and external ID setup first.");
    const roleArn = operation === "recheck" ? existing?.role_arn : form.get("roleArn");
    if (typeof roleArn !== "string" || !roleArn.trim()) throw new IntegrationError("Enter an IAM role ARN to check.");

    let verified: Awaited<ReturnType<typeof verifyOrganizationAwsConnection>>;
    try {
      verified = await verifyOrganizationAwsConnection(config, organization, roleArn, organizationExternalId(config, organization));
    } catch (error) {
      if (operation === "recheck") await persist("failed");
      throw error;
    }

    if (operation === "test") {
      return { status: "success", message: `AWS verified access to account ${verified.accountId}. Select Save connection to connect it.` };
    }
    await persist("connect", verified.roleArn);
    return { status: "success", message: "AWS connection verified and saved." };
  } catch (error) {
    return {
      status: "failed",
      message: error instanceof IntegrationError || error instanceof AwsVerificationError
        ? error.message : "Unable to complete the AWS connection request. Try again.",
    };
  }
}
