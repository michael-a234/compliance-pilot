import "server-only";
import { randomUUID } from "node:crypto";
import { brokerSignature, brokerSigningKeyPattern, customerAccountId, runtimeRoleArn } from "./broker-protocol";
import { AwsVerificationError, parseRoleArn, verifyAveroPrincipal, verifyAwsConnection, type AwsConfig } from "./sts";

async function callBroker(config: AwsConfig, organization: string, roleArn?: string, externalId?: string) {
  const key = process.env.AVERO_AWS_BROKER_SIGNING_SECRET ?? "";
  const url = process.env.AVERO_AWS_BROKER_URL ?? "";
  if (!brokerSigningKeyPattern.test(key)
    || !/^https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws\/$/.test(url)
    || config.principal.arn !== runtimeRoleArn) {
    throw new AwsVerificationError("Avero must configure its AWS verification service before AWS setup is available.");
  }
  const body = JSON.stringify({ operation: roleArn ? "connection" : "identity", organization, roleArn, externalId });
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
    const result = await response.json();
    if (response.status === 422 && typeof result?.message === "string" && result.message.length <= 240) {
      throw new AwsVerificationError(result.message);
    }
    const expectedRole = roleArn ?? config.principal.arn;
    const expectedAccount = roleArn ? customerAccountId : config.principal.account;
    if (!response.ok || result?.status !== "verified" || result.accountId !== expectedAccount || result.roleArn !== expectedRole) {
      throw new AwsVerificationError("The AWS verification service did not confirm the requested identity.");
    }
    return { accountId: expectedAccount, roleArn: expectedRole };
  } catch (error) {
    if (error instanceof AwsVerificationError) throw error;
    throw new AwsVerificationError("The AWS verification service is unavailable. Try again.");
  }
}

function brokerRequired() {
  return process.env.NODE_ENV === "production" || Boolean(process.env.AVERO_AWS_BROKER_URL || process.env.AVERO_AWS_BROKER_SIGNING_SECRET);
}

export async function verifyRuntimeForOrganization(config: AwsConfig, organization: string) {
  if (!brokerRequired()) return verifyAveroPrincipal(config);
  await callBroker(config, organization);
}

export async function verifyOrganizationAwsConnection(config: AwsConfig, organization: string, roleArn: string, externalId: string) {
  if (!brokerRequired()) return verifyAwsConnection(config, roleArn, externalId);
  const role = parseRoleArn(roleArn);
  if (!role || role.account !== customerAccountId) {
    throw new AwsVerificationError("Enter the approved Northstar Labs IAM role ARN.");
  }
  return callBroker(config, organization, role.arn, externalId);
}
