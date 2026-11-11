import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { AssumeRoleCommand, GetCallerIdentityCommand, STSClient, type STSClientConfig } from "@aws-sdk/client-sts";

export function parseRoleArn(value: string) {
  const arn = value.trim();
  const match = /^arn:aws:iam::([0-9]{12}):role\/(?:[!-~]+\/)?([A-Za-z0-9_+=,.@-]{1,64})$/.exec(arn);
  return arn.length <= 2048 && match ? { arn, account: match[1], name: match[2] } : null;
}

export type AwsConfig = { principal: NonNullable<ReturnType<typeof parseRoleArn>>; region: string; externalIdSecret: string };
export type AwsRuntime = Pick<AwsConfig, "principal" | "region">;
type Client = Pick<STSClient, "send" | "destroy">;
type ClientFactory = (config: STSClientConfig) => Client;

export class AwsVerificationError extends Error {}

export function getAwsConfig(): AwsConfig | null {
  const principal = parseRoleArn(process.env.AVERO_AWS_PRINCIPAL_ARN ?? "");
  const externalIdSecret = process.env.AVERO_AWS_EXTERNAL_ID_SECRET ?? "";
  if (!principal || Buffer.byteLength(externalIdSecret) < 32) return null;
  return { principal, externalIdSecret, region: process.env.AWS_REGION || "us-east-1" };
}

export function organizationExternalId(config: AwsConfig, organizationId: string) {
  return createHmac("sha256", config.externalIdSecret).update(`avero-aws-v1:${organizationId}`).digest("hex");
}

const createClient: ClientFactory = (config) => new STSClient({ ...config, ignoreConfiguredEndpointUrls: true });
const identityOnlyPolicy = JSON.stringify({
  Version: "2012-10-17",
  Statement: [{ Effect: "Deny", Action: "*", Resource: "*" }],
});

function awsErrorName(error: unknown) {
  return error instanceof Error ? error.name : "";
}

function accessDenied(error: unknown) {
  return ["AccessDenied", "AccessDeniedException"].includes(awsErrorName(error));
}

function readableFailure(error: unknown) {
  if (error instanceof AwsVerificationError) return error;
  if (accessDenied(error)) return new AwsVerificationError("AWS denied access. Check the role trust policy, external ID, and Avero role permissions.");
  if (["ExpiredToken", "ExpiredTokenException", "InvalidClientTokenId", "UnrecognizedClientException", "CredentialsProviderError", "SignatureDoesNotMatch"].includes(awsErrorName(error))) {
    return new AwsVerificationError("The Avero AWS runtime session is unavailable or expired. Ask your Avero administrator to refresh it.");
  }
  return new AwsVerificationError("AWS could not complete the connection check. Try again.");
}

async function withDeadline<T>(operation: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new AwsVerificationError("AWS connection check timed out. Try again."));
          controller.abort();
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    throw readableFailure(error);
  } finally {
    clearTimeout(timer);
  }
}

async function checkSource(client: Client, config: AwsRuntime, signal: AbortSignal) {
  const identity = await client.send(new GetCallerIdentityCommand({}), { abortSignal: signal });
  const prefix = `arn:aws:sts::${config.principal.account}:assumed-role/${config.principal.name}/`;
  if (identity.Account !== config.principal.account || !identity.Arn?.startsWith(prefix)) {
    throw new AwsVerificationError("The Avero AWS runtime identity does not match its configured IAM role.");
  }
}

export async function verifyAveroPrincipal(config: AwsRuntime, factory = createClient) {
  const client = factory({ region: config.region, maxAttempts: 1 });
  try {
    await withDeadline((signal) => checkSource(client, config, signal), 6000);
  } finally {
    client.destroy();
  }
}

async function withVerifiedCustomerSession<T>(
  config: AwsRuntime, roleArn: string, externalId: string, policy: string,
  useSession: (session: VerifiedCustomerSession) => T, factory: ClientFactory, timeoutMs: number,
) {
  const role = parseRoleArn(roleArn);
  if (!role) throw new AwsVerificationError("Enter a valid IAM role ARN for a commercial AWS account.");
  if (!/^[a-f0-9]{64}$/.test(externalId)) throw new AwsVerificationError("The organization external ID is unavailable.");
  if (role.account === config.principal.account) {
    throw new AwsVerificationError("Use a customer role in a different AWS account from the Avero runtime role.");
  }
  const source = factory({ region: config.region, maxAttempts: 1 });
  let assumed: Client | undefined;
  try {
    return await withDeadline(async (signal) => {
      await checkSource(source, config, signal);
      const roleSessionName = `avero-verify-${randomUUID()}`;
      const assume = (id: string | undefined, sessionPolicy: string) => {
        signal.throwIfAborted();
        return source.send(new AssumeRoleCommand({
          RoleArn: role.arn, RoleSessionName: roleSessionName,
          DurationSeconds: 900, ExternalId: id, Policy: sessionPolicy,
        }), { abortSignal: signal });
      };
      const result = await assume(externalId, policy);
      const credentials = result.Credentials;
      if (!credentials?.AccessKeyId || !credentials.SecretAccessKey || !credentials.SessionToken
        || !credentials.Expiration || credentials.Expiration <= new Date()) {
        throw new AwsVerificationError("AWS did not return a usable temporary session. Try again.");
      }
      // A role that accepts missing or incorrect IDs is unsafe for a shared principal.
      for (const id of [undefined, randomUUID()]) {
        try {
          await assume(id, identityOnlyPolicy);
        } catch (error) {
          if (accessDenied(error)) continue;
          throw error;
        }
        throw new AwsVerificationError("The role trust policy must reject requests with a missing or incorrect external ID.");
      }
      signal.throwIfAborted();
      const sessionCredentials = { accessKeyId: credentials.AccessKeyId, secretAccessKey: credentials.SecretAccessKey, sessionToken: credentials.SessionToken };
      assumed = factory({
        region: config.region, maxAttempts: 1,
        credentials: sessionCredentials,
      });
      const identity = await assumed.send(new GetCallerIdentityCommand({}), { abortSignal: signal });
      const expectedArn = `arn:aws:sts::${role.account}:assumed-role/${role.name}/${roleSessionName}`;
      if (identity.Account !== role.account || identity.Arn !== expectedArn || identity.Arn !== result.AssumedRoleUser?.Arn) {
        throw new AwsVerificationError("AWS returned an identity that does not match the supplied role and account.");
      }
      return useSession({ accountId: role.account, roleArn: role.arn, credentials: sessionCredentials });
    }, timeoutMs);
  } finally {
    assumed?.destroy();
    source.destroy();
  }
}

type VerifiedCustomerSession = {
  accountId: string;
  roleArn: string;
  credentials: { accessKeyId: string; secretAccessKey: string; sessionToken: string };
};

export async function verifyAwsConnection(
  config: AwsRuntime, roleArn: string, externalId: string, factory = createClient, timeoutMs = 15000,
) {
  return withVerifiedCustomerSession(config, roleArn, externalId, identityOnlyPolicy,
    ({ accountId, roleArn }) => ({ accountId, roleArn }), factory, timeoutMs);
}

// Lambda only. The caller must keep the temporary session inside the broker.
export async function assumeS3EvidenceSession(config: AwsRuntime, roleArn: string, externalId: string, factory = createClient) {
  const role = parseRoleArn(roleArn);
  if (!role) throw new AwsVerificationError("The customer role ARN is invalid.");
  const policy = JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      { Effect: "Allow", Action: ["s3:ListAllMyBuckets", "s3:GetAccountPublicAccessBlock"], Resource: "*" },
      { Effect: "Allow", Action: "s3:GetBucketPublicAccessBlock", Resource: "arn:aws:s3:::*",
        Condition: { StringEquals: { "s3:ResourceAccount": role.account } } },
    ],
  });
  return withVerifiedCustomerSession(config, roleArn, externalId, policy, (session) => session, factory, 5000);
}
