import { GetPublicAccessBlockCommand, ListBucketsCommand, S3Client } from "@aws-sdk/client-s3";
import { GetPublicAccessBlockCommand as AccountBlockCommand, S3ControlClient } from "@aws-sdk/client-s3-control";
import { assumeS3EvidenceSession, type AwsRuntime } from "../src/lib/aws/sts";
import {
  maxS3Buckets, protectionFlags, s3BucketPattern, s3Operation, s3RegionPattern,
  type EvidenceErrorCode, type ProtectionObservation, type S3Evidence,
} from "../src/lib/aws/s3-evidence";

type Bucket = { Name?: string; BucketRegion?: string };
type AwsFlags = Partial<Record<(typeof protectionFlags)[number], boolean>>;
type Reads = {
  list: (token: string | undefined, signal: AbortSignal) => Promise<{ Buckets?: Bucket[]; ContinuationToken?: string }>;
  account: (signal: AbortSignal) => Promise<AwsFlags | undefined>;
  bucket: (name: string, region: string, signal: AbortSignal) => Promise<AwsFlags | undefined>;
};
type Collection = { organizationId: string; scanId: string; awsAccountId: string; roleArn: string };

function describe(error: unknown): NonNullable<ProtectionObservation["error"]> {
  const value = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  const status = value?.$metadata?.httpStatusCode;
  const httpStatus = typeof status === "number" && status >= 400 && status <= 599 ? status : null;
  const name = value?.name ?? "";
  let code: EvidenceErrorCode = "upstream_error";
  if (name === "NoSuchPublicAccessBlockConfiguration") code = "no_configuration";
  else if (name === "NoSuchBucket") code = "bucket_not_found";
  else if (httpStatus === 403 || /^AccessDenied/.test(name)) code = "access_denied";
  else if (httpStatus === 429 || /^(SlowDown|Throttl|TooManyRequests)/.test(name)) code = "throttled";
  else if (/^(AbortError|TimeoutError|RequestTimeout)/.test(name)) code = "timeout";
  return { code, httpStatus };
}

async function boundedRead<T>(read: (signal: AbortSignal) => Promise<T>, deadline: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    deadline.throwIfAborted();
    try {
      return await read(AbortSignal.any([deadline, AbortSignal.timeout(2200)]));
    } catch (error) {
      const failure = describe(error);
      if (attempt || deadline.aborted || (failure.code !== "throttled"
        && !(failure.code === "upstream_error" && (failure.httpStatus === null || failure.httpStatus >= 500)))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

function unknown(code: EvidenceErrorCode): ProtectionObservation {
  return { state: "unknown", observedAt: new Date().toISOString(), flags: null, error: { code, httpStatus: null } };
}

async function observe(read: (signal: AbortSignal) => Promise<AwsFlags | undefined>, deadline: AbortSignal): Promise<ProtectionObservation> {
  try {
    const flags = await boundedRead(read, deadline);
    if (!flags) return unknown("invalid_response");
    return {
      state: "observed", observedAt: new Date().toISOString(), error: null,
      flags: { BlockPublicAcls: flags.BlockPublicAcls ?? null, IgnorePublicAcls: flags.IgnorePublicAcls ?? null,
        BlockPublicPolicy: flags.BlockPublicPolicy ?? null, RestrictPublicBuckets: flags.RestrictPublicBuckets ?? null },
    };
  } catch (error) {
    const detail = describe(error);
    return { state: detail.code === "no_configuration" ? "missing" : "unknown",
      observedAt: new Date().toISOString(), flags: null, error: detail };
  }
}

export async function collectS3Evidence(input: Collection, reads: Reads, deadline: AbortSignal): Promise<S3Evidence> {
  const accountRead = observe(reads.account, deadline);
  const inventory = new Map<string, string | null>();
  const tokens = new Set<string>();
  let next: string | undefined;
  let pagesRead = 0;
  let reason: S3Evidence["inventory"]["reason"] = null;
  try {
    do {
      const page = await boundedRead((signal) => reads.list(next, signal), deadline);
      pagesRead++;
      for (const { Name, BucketRegion } of page.Buckets ?? []) {
        if (!Name || !s3BucketPattern.test(Name)) { reason = "pagination_error"; continue; }
        if (!inventory.has(Name) && inventory.size >= maxS3Buckets) { reason = "limit_reached"; break; }
        const region = BucketRegion && s3RegionPattern.test(BucketRegion) ? BucketRegion : null;
        if (inventory.has(Name) && inventory.get(Name) !== region) {
          inventory.set(Name, null);
          reason = "pagination_error";
        } else inventory.set(Name, region);
      }
      next = page.ContinuationToken;
      if (next && (typeof next !== "string" || next.length > 1024 || tokens.has(next))) { reason = "pagination_error"; break; }
      if (next) tokens.add(next);
      if (next && (pagesRead >= 4 || inventory.size >= maxS3Buckets)) { reason ??= "limit_reached"; break; }
    } while (next);
  } catch (error) {
    reason = describe(error).code;
  }
  const entries = [...inventory];
  const buckets: S3Evidence["buckets"] = new Array(entries.length);
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
    while (index < entries.length) {
      const current = index++;
      const [name, region] = entries[current];
      const block = !region ? unknown("region_unknown")
        : await observe((signal) => reads.bucket(name, region, signal), deadline);
      buckets[current] = { name, region, regionSource: "s3:ListBuckets", publicAccessBlock: { ...block, api: "s3:GetPublicAccessBlock" } };
    }
  }));
  const account = await accountRead;
  return {
    schemaVersion: 1, scanId: input.scanId, organizationId: input.organizationId, awsAccountId: input.awsAccountId,
    collectedAt: new Date().toISOString(),
    source: { provider: "aws", service: "s3", collector: "avero-aws-broker", operation: s3Operation, verifiedCustomerRoleArn: input.roleArn },
    inventory: { state: reason ? pagesRead ? "partial" : "unknown" : "complete", reason, pagesRead, bucketsDiscovered: buckets.length },
    account: { ...account, api: "s3control:GetPublicAccessBlock" }, buckets,
  };
}

export async function scanS3PublicAccess(runtime: AwsRuntime, roleArn: string, externalId: string, organizationId: string, scanId: string) {
  const deadline = AbortSignal.timeout(15000);
  const session = await assumeS3EvidenceSession(runtime, roleArn, externalId);
  const config = { credentials: session.credentials, maxAttempts: 1, ignoreConfiguredEndpointUrls: true };
  const clients = new Map<string, S3Client>();
  function s3(region: string) {
    let client = clients.get(region);
    if (!client) { client = new S3Client({ ...config, region }); clients.set(region, client); }
    return client;
  }
  const control = new S3ControlClient({ ...config, region: runtime.region });
  try {
    return await collectS3Evidence({ organizationId, scanId, awsAccountId: session.accountId, roleArn: session.roleArn }, {
      list: (token, abortSignal) => s3(runtime.region).send(new ListBucketsCommand({ MaxBuckets: 25, ContinuationToken: token }), { abortSignal }),
      account: async (abortSignal) => (await control.send(new AccountBlockCommand({ AccountId: session.accountId }), { abortSignal })).PublicAccessBlockConfiguration,
      bucket: async (name, region, abortSignal) => (await s3(region).send(new GetPublicAccessBlockCommand({
        Bucket: name, ExpectedBucketOwner: session.accountId,
      }), { abortSignal })).PublicAccessBlockConfiguration,
    }, deadline);
  } finally {
    control.destroy();
    for (const client of clients.values()) client.destroy();
  }
}
