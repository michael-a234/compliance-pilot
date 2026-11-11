export const s3Operation = "s3_public_access_v1";
export const maxS3Buckets = 100;
export const maxS3EvidenceBytes = 128 * 1024;
export const protectionFlags = ["BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"] as const;
const errorCodes = ["no_configuration", "access_denied", "bucket_not_found", "region_unknown", "throttled", "timeout", "upstream_error", "invalid_response"] as const;
export type EvidenceErrorCode = (typeof errorCodes)[number];
export type ProtectionObservation = {
  state: "observed" | "missing" | "unknown";
  observedAt: string;
  flags: Record<(typeof protectionFlags)[number], boolean | null> | null;
  error: { code: EvidenceErrorCode; httpStatus: number | null } | null;
};
export type S3Evidence = {
  schemaVersion: 1;
  scanId: string;
  organizationId: string;
  awsAccountId: string;
  collectedAt: string;
  source: { provider: "aws"; service: "s3"; collector: "avero-aws-broker"; operation: typeof s3Operation; verifiedCustomerRoleArn: string };
  inventory: { state: "complete" | "partial" | "unknown"; pagesRead: number; bucketsDiscovered: number;
    reason: EvidenceErrorCode | "limit_reached" | "pagination_error" | null };
  account: ProtectionObservation & { api: "s3control:GetPublicAccessBlock" };
  buckets: { name: string; region: string | null; regionSource: "s3:ListBuckets";
    publicAccessBlock: ProtectionObservation & { api: "s3:GetPublicAccessBlock" } }[];
};

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

export const s3RegionPattern = /^(?:af|ap|ca|eu|il|me|mx|sa|us)-(?!gov-)[a-z]+-\d$/;
export const s3BucketPattern = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const utc = (value: unknown) => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value));
const errorCode = (value: unknown) => errorCodes.some((code) => code === value);

function observation(value: unknown, api: string, collectedAt: string) {
  if (!fields(value, ["api", "state", "observedAt", "flags", "error"]) || value.api !== api
    || typeof value.observedAt !== "string" || !utc(value.observedAt) || value.observedAt > collectedAt) return false;
  if (value.state === "observed") {
    const flags = value.flags;
    return value.error === null && fields(flags, [...protectionFlags])
      && protectionFlags.every((flag) => flags[flag] === null || typeof flags[flag] === "boolean");
  }
  if (value.flags !== null || !fields(value.error, ["code", "httpStatus"]) || !errorCode(value.error.code)) return false;
  const status = value.error.httpStatus;
  return (status === null || (typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599))
    && (value.state === "missing" ? value.error.code === "no_configuration" : value.state === "unknown" && value.error.code !== "no_configuration");
}

export function isExpectedS3Evidence(
  value: unknown, expected: { scanId: string; organizationId: string; accountId: string; roleArn: string },
): value is S3Evidence {
  if (!fields(value, ["schemaVersion", "scanId", "organizationId", "awsAccountId", "collectedAt", "source", "inventory", "account", "buckets"])
    || value.schemaVersion !== 1 || value.scanId !== expected.scanId || value.organizationId !== expected.organizationId
    || value.awsAccountId !== expected.accountId || typeof value.collectedAt !== "string" || !utc(value.collectedAt)
    || Math.abs(Date.now() - Date.parse(value.collectedAt)) > 60000) return false;
  const { inventory, source, buckets, collectedAt } = value;
  if (!fields(source, ["provider", "service", "collector", "operation", "verifiedCustomerRoleArn"])
    || source.provider !== "aws" || source.service !== "s3" || source.collector !== "avero-aws-broker"
    || source.operation !== s3Operation || source.verifiedCustomerRoleArn !== expected.roleArn) return false;
  if (!fields(inventory, ["state", "pagesRead", "bucketsDiscovered", "reason"])
    || !Array.isArray(buckets) || buckets.length > maxS3Buckets || inventory.bucketsDiscovered !== buckets.length
    || typeof inventory.pagesRead !== "number" || !Number.isInteger(inventory.pagesRead) || inventory.pagesRead < 0 || inventory.pagesRead > 4
    || (inventory.state === "complete" ? inventory.reason !== null || inventory.pagesRead === 0
      : (inventory.state !== "partial" && inventory.state !== "unknown")
      || (!errorCode(inventory.reason) && inventory.reason !== "limit_reached" && inventory.reason !== "pagination_error"))) return false;
  if (!observation(value.account, "s3control:GetPublicAccessBlock", collectedAt)) return false;
  const names = new Set<string>();
  for (const bucket of buckets) {
    if (!fields(bucket, ["name", "region", "regionSource", "publicAccessBlock"]) || typeof bucket.name !== "string"
      || !s3BucketPattern.test(bucket.name) || names.has(bucket.name) || bucket.regionSource !== "s3:ListBuckets"
      || (bucket.region !== null && (typeof bucket.region !== "string" || !s3RegionPattern.test(bucket.region)))
      || !observation(bucket.publicAccessBlock, "s3:GetPublicAccessBlock", collectedAt)
      || (bucket.region === null && (bucket.publicAccessBlock as ProtectionObservation).state !== "unknown")) return false;
    names.add(bucket.name);
  }
  return true;
}

export function evaluateProtection(observation: ProtectionObservation) {
  if (observation.state === "missing") return "gap" as const;
  if (observation.state !== "observed" || !observation.flags) return "unknown" as const;
  const flags = observation.flags;
  if (protectionFlags.some((flag) => flags[flag] === false)) return "gap" as const;
  return protectionFlags.every((flag) => flags[flag] === true) ? "protected" as const : "unknown" as const;
}

export function evaluateS3Evidence(evidence: S3Evidence) {
  const account = evaluateProtection(evidence.account);
  const buckets = evidence.buckets.map(({ name, publicAccessBlock }) => ({ name, result: evaluateProtection(publicAccessBlock) }));
  const gaps = Number(account === "gap") + buckets.filter(({ result }) => result === "gap").length;
  const incomplete = evidence.inventory.state !== "complete" || account === "unknown" || buckets.some(({ result }) => result === "unknown");
  return {
    status: gaps ? "failed" as const : incomplete ? "unable_to_verify" as const : "passed" as const,
    checked_at: evidence.collectedAt,
    finding: gaps ? `Public Access Block configuration gaps found at ${gaps} scope(s).${incomplete ? " Some settings could not be verified." : ""}`
      : incomplete ? "Public Access Block coverage is incomplete." : "All four Public Access Block flags were enabled at every applicable scope.",
    remediation: gaps ? "Review missing or disabled protections for the affected account and buckets." : incomplete ? "Review permissions and collection errors, then run the check again." : null,
    evaluation: { ruleVersion: 1, criterion: "CC6.1", account, buckets, incomplete },
    evidence,
  };
}
