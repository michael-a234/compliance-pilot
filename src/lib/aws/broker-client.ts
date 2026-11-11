import "server-only";
import { randomUUID } from "node:crypto";
import { brokerSignature, brokerSigningKeyPattern, customerAccountId, runtimeRoleArn } from "./broker-protocol";
import { AwsVerificationError, parseRoleArn, verifyAveroPrincipal, verifyAwsConnection, type AwsConfig } from "./sts";
import { isExpectedS3Evidence, maxS3EvidenceBytes, s3Operation } from "./s3-evidence";

type BrokerRequest = { operation: "identity"; organization: string }
  | { operation: "connection"; organization: string; roleArn: string; externalId: string }
  | { operation: typeof s3Operation; organization: string; roleArn: string; externalId: string; scanId: string };

async function callBroker(config: AwsConfig, request: BrokerRequest) {
  const key = process.env.AVERO_AWS_BROKER_SIGNING_SECRET ?? "";
  const url = process.env.AVERO_AWS_BROKER_URL ?? "";
  if (!brokerSigningKeyPattern.test(key)
    || !/^https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws\/$/.test(url)
    || config.principal.arn !== runtimeRoleArn) {
    throw new AwsVerificationError("Avero must configure its AWS verification service before AWS setup is available.");
  }
  const body = JSON.stringify(request);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  try {
    const response = await fetch(url, {
      method: "POST", body, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(21000),
      headers: {
        "content-type": "application/json",
        "x-avero-timestamp": timestamp,
        "x-avero-nonce": nonce,
        "x-avero-signature": brokerSignature(key, timestamp, nonce, body),
      },
    });
    if (response.status >= 300 && response.status < 400) {
      throw new AwsVerificationError("The AWS verification service returned an unexpected redirect.");
    }
    if (response.status === 403) throw new AwsVerificationError("AWS verification is unavailable for this organization or role.");
    const reader = response.body?.getReader();
    if (!reader) throw new AwsVerificationError("The AWS verification service returned an empty response.");
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxS3EvidenceBytes) {
        await reader.cancel();
        throw new AwsVerificationError("The AWS verification response exceeded the size limit.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const result = JSON.parse(text + decoder.decode());
    if (response.status === 422 && typeof result?.message === "string" && result.message.length <= 240) {
      throw new AwsVerificationError(result.message);
    }
    if (!response.ok) {
      throw new AwsVerificationError("The AWS verification service did not confirm the requested identity.");
    }
    return result as unknown;
  } catch (error) {
    if (error instanceof AwsVerificationError) throw error;
    throw new AwsVerificationError("The AWS verification service is unavailable. Try again.");
  }
}

function expectedIdentity(result: unknown, accountId: string, roleArn: string) {
  const identity = result as { status?: unknown; accountId?: unknown; roleArn?: unknown } | null;
  if (identity?.status !== "verified" || identity.accountId !== accountId || identity.roleArn !== roleArn) {
    throw new AwsVerificationError("The AWS verification service did not confirm the requested identity.");
  }
  return { accountId, roleArn };
}

function brokerRequired() {
  return process.env.NODE_ENV === "production" || Boolean(process.env.AVERO_AWS_BROKER_URL || process.env.AVERO_AWS_BROKER_SIGNING_SECRET);
}

export async function verifyRuntimeForOrganization(config: AwsConfig, organization: string) {
  if (!brokerRequired()) return verifyAveroPrincipal(config);
  expectedIdentity(await callBroker(config, { operation: "identity", organization }), config.principal.account, config.principal.arn);
}

export async function verifyOrganizationAwsConnection(config: AwsConfig, organization: string, roleArn: string, externalId: string) {
  if (!brokerRequired()) return verifyAwsConnection(config, roleArn, externalId);
  const role = parseRoleArn(roleArn);
  if (!role || role.account !== customerAccountId) {
    throw new AwsVerificationError("Enter the approved Northstar Labs IAM role ARN.");
  }
  return expectedIdentity(await callBroker(config, { operation: "connection", organization, roleArn: role.arn, externalId }), role.account, role.arn);
}

export async function collectOrganizationS3Evidence(
  config: AwsConfig, organization: string, roleArn: string, externalId: string, scanId: string, accountId: string,
) {
  if (accountId !== customerAccountId || parseRoleArn(roleArn)?.account !== accountId) {
    throw new AwsVerificationError("The saved AWS account is outside the S3 pilot.");
  }
  const result = await callBroker(config, { operation: s3Operation, organization, roleArn, externalId, scanId });
  if (!isExpectedS3Evidence(result, { scanId, organizationId: organization, accountId, roleArn })) {
    throw new AwsVerificationError("The broker returned invalid S3 evidence.");
  }
  return result;
}
