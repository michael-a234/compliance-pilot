import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { isUuid } from "../src/lib/assessments/types";
import {
  brokerSigningKeyPattern, customerAccountId, maxBrokerBodyBytes, noncePattern, runtimeRoleArn, validBrokerSignature,
} from "../src/lib/aws/broker-protocol";
import { AwsVerificationError, parseRoleArn, verifyAveroPrincipal, verifyAwsConnection } from "../src/lib/aws/sts";
import { maxS3EvidenceBytes, s3Operation } from "../src/lib/aws/s3-evidence";
import { scanS3PublicAccess } from "./s3-collector";

type Event = {
  requestContext?: { http?: { method?: string } };
  rawPath?: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
};

type Config = { signingKey: string; organization: string; roleArn: string; region: string };
type Dependencies = {
  claimNonce: (nonce: string, expiresAt: number) => Promise<boolean>;
  verifyIdentity: typeof verifyAveroPrincipal;
  verifyConnection: typeof verifyAwsConnection;
  collectS3: typeof scanS3PublicAccess;
  now?: () => number;
};

const principal = parseRoleArn(runtimeRoleArn)!;

function reply(statusCode: number, body: object) {
  return { statusCode, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) };
}

export function createBroker(config: Config, deps: Dependencies) {
  if (!brokerSigningKeyPattern.test(config.signingKey) || !isUuid(config.organization)
    || parseRoleArn(config.roleArn)?.account !== customerAccountId || config.roleArn !== config.roleArn.trim()) {
    throw new Error("Invalid AWS broker configuration.");
  }
  const runtime = { principal, region: config.region };

  return async (event: Event) => {
    if (event.requestContext?.http?.method !== "POST" || event.rawPath !== "/" || event.rawQueryString) {
      return reply(405, { status: "rejected" });
    }
    const body = event.body ?? "";
    if (event.isBase64Encoded || Buffer.byteLength(body) > maxBrokerBodyBytes) return reply(400, { status: "rejected" });
    const timestamp = event.headers?.["x-avero-timestamp"] ?? "";
    const nonce = event.headers?.["x-avero-nonce"] ?? "";
    const signature = event.headers?.["x-avero-signature"] ?? "";
    const now = Math.floor((deps.now ?? Date.now)() / 1000);
    const age = now - Number(timestamp);
    if (!/^\d{10}$/.test(timestamp) || age < -5 || age > 30 || !noncePattern.test(nonce)
      || !validBrokerSignature(config.signingKey, timestamp, nonce, body, signature)) {
      return reply(401, { status: "rejected" });
    }

    let request;
    try {
      request = JSON.parse(body);
    } catch {
      return reply(400, { status: "rejected" });
    }
    if (!request || typeof request !== "object" || !["identity", "connection", s3Operation].includes(request.operation)) {
      return reply(400, { status: "rejected" });
    }
    if (request.organization !== config.organization
      || (request.operation !== "identity" && request.roleArn !== config.roleArn)) {
      return reply(403, { status: "rejected" });
    }
    const s3 = request.operation === s3Operation;
    if (request.operation === "identity" ? Object.keys(request).length !== 2
      : Object.keys(request).length !== (s3 ? 5 : 4) || typeof request.externalId !== "string"
        || !/^[a-f0-9]{64}$/.test(request.externalId)
        || (s3 && (typeof request.scanId !== "string" || !isUuid(request.scanId)))) {
      return reply(400, { status: "rejected" });
    }

    try {
      if (!await deps.claimNonce(nonce, now + 120)) return reply(409, { status: "rejected" });
    } catch {
      return reply(503, { status: "unavailable" });
    }
    try {
      if (request.operation === "identity") {
        await deps.verifyIdentity(runtime);
        return reply(200, { status: "verified", accountId: principal.account, roleArn: principal.arn });
      }
      if (s3) {
        const evidence = await deps.collectS3(runtime, config.roleArn, request.externalId, config.organization, request.scanId);
        const response = reply(200, evidence);
        return Buffer.byteLength(response.body) <= maxS3EvidenceBytes ? response : reply(503, { status: "unavailable" });
      }
      const verified = await deps.verifyConnection(runtime, config.roleArn, request.externalId);
      return reply(200, { status: "verified", accountId: verified.accountId, roleArn: verified.roleArn });
    } catch (error) {
      if (error instanceof AwsVerificationError) return reply(422, { status: "failed", message: error.message });
      return reply(503, { status: "unavailable" });
    }
  };
}

let broker: ReturnType<typeof createBroker> | undefined;

export async function handler(event: Event, context?: { awsRequestId?: string }) {
  if (event.requestContext?.http?.method !== "POST" || event.rawPath !== "/" || event.rawQueryString) {
    return reply(405, { status: "rejected" });
  }
  if (event.isBase64Encoded || Buffer.byteLength(event.body ?? "") > maxBrokerBodyBytes) {
    return reply(400, { status: "rejected" });
  }
  if (!event.headers?.["x-avero-signature"]) return reply(401, { status: "rejected" });

  let stage = "unexpected_handler_error";
  try {
    if (!broker) {
      stage = "invalid_configuration";
      const table = process.env.AVERO_AWS_BROKER_NONCE_TABLE;
      if (!table?.trim()) throw new Error();
      const region = process.env.AWS_REGION || "us-east-1";
      const configuredBroker = createBroker({
        region,
        signingKey: process.env.AVERO_AWS_BROKER_SIGNING_SECRET ?? "",
        organization: process.env.AVERO_AWS_BROKER_ORGANIZATION_ID ?? "",
        roleArn: process.env.AVERO_AWS_BROKER_CUSTOMER_ROLE_ARN ?? "",
      }, {
        verifyIdentity: verifyAveroPrincipal,
        verifyConnection: verifyAwsConnection,
        collectS3: scanS3PublicAccess,
        async claimNonce(nonce, expiresAt) {
          try {
            await db.send(new PutItemCommand({
              TableName: table,
              Item: { nonce: { S: nonce }, expires_at: { N: String(expiresAt) } },
              ConditionExpression: "attribute_not_exists(nonce)",
            }), { abortSignal: AbortSignal.timeout(2000) });
            return true;
          } catch (error) {
            if (error instanceof Error && error.name === "ConditionalCheckFailedException") return false;
            throw error;
          }
        },
      });
      stage = "client_initialization_failed";
      const db = new DynamoDBClient({ region, maxAttempts: 1, ignoreConfiguredEndpointUrls: true });
      broker = configuredBroker;
    }
    stage = "unexpected_handler_error";
    return await broker(event);
  } catch {
    console.error(JSON.stringify({ event: "aws_broker_unavailable", stage, requestId: context?.awsRequestId }));
    return reply(503, { status: "unavailable" });
  }
}
