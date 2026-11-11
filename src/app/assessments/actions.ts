"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { collectOrganizationS3Evidence } from "@/lib/aws/broker-client";
import { awsConnectionStore, IntegrationError, readAwsConnection, requireAwsAdmin } from "@/lib/aws/connections";
import { evaluateS3Evidence } from "@/lib/aws/s3-evidence";
import { isS3PilotEnabled } from "@/lib/aws/s3-pilot";
import { AwsVerificationError, getAwsConfig, organizationExternalId } from "@/lib/aws/sts";

type ScanFeedback = { message: string; success: boolean };

export async function runS3Scan(_previous: ScanFeedback, form: FormData): Promise<ScanFeedback> {
  try {
    const organization = form.get("organization");
    if (typeof organization !== "string") throw new IntegrationError("Choose an available organization.");
    const actor = await requireAwsAdmin(organization);
    if (!isS3PilotEnabled(organization)) throw new IntegrationError("S3 collection is not enabled for this organization.");
    const config = getAwsConfig();
    const store = awsConnectionStore();
    if (!config || !store) throw new IntegrationError("AWS assessment setup is unavailable.");
    const connection = await readAwsConnection(store, actor, organization);
    if (connection?.status !== "connected") throw new IntegrationError("Verify and save an AWS connection first.");

    const scanId = randomUUID();
    const params = { p_actor: actor, p_organization: organization, p_revision: connection.revision, p_scan: scanId };
    const begin = await store.rpc("begin_s3_scan", params);
    if (begin.error) throw new IntegrationError("Unable to start the scan. Check your AWS connection and organization access.");
    if (begin.data !== true) throw new IntegrationError("A recent scan is running or just finished. Try again in a minute.");

    const evidence = await collectOrganizationS3Evidence(config, organization, connection.role_arn,
      organizationExternalId(config, organization), scanId, connection.account_id);
    const published = await store.rpc("publish_s3_scan", { ...params, p_result: evaluateS3Evidence(evidence) });
    if (published.error || published.data !== true) throw new IntegrationError("The scan result could not be published. Check your AWS connection and try again.");
    revalidatePath("/assessments");
    revalidatePath("/dashboard");
    return { message: "S3 Public Access Block results are available below.", success: true };
  } catch (error) {
    return { message: error instanceof IntegrationError || error instanceof AwsVerificationError
      ? error.message : "Unable to complete the S3 scan. Try again.", success: false };
  }
}
