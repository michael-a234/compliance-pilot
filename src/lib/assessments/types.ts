import type { evaluateS3Evidence } from "../aws/s3-evidence";

export type Control = { id: string; code: string; criterion: string; title: string; description: string };

export const starterCodes = ["SEC-01", "SEC-02", "SEC-03", "SEC-04", "SEC-05", "SEC-06", "SEC-07", "SEC-08"];

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export const verificationLabels = {
  not_checked: "Not checked",
  passed: "Passed",
  failed: "Failed",
  unable_to_verify: "Unable to verify",
  not_automatable: "Not automatable",
} as const;

type CompletedStatus = "passed" | "failed" | "unable_to_verify";
type CheckResult = {
  status: CompletedStatus;
  checked_at: string;
  finding: string;
  remediation: string | null;
};

export const awsChecks = [
  { id: "s3_public_access", title: "S3 public access", source: "AWS S3", criterion: "CC6.1" },
  { id: "s3_encryption", title: "S3 default encryption", source: "AWS S3", criterion: "CC6.1" },
  { id: "cloudtrail_logging", title: "CloudTrail logging", source: "AWS CloudTrail", criterion: "CC7.2", control: "SEC-07" },
  { id: "iam_account_security", title: "IAM account security", source: "AWS IAM", criterion: "CC6.1", control: "SEC-05" },
  { id: "security_group_exposure", title: "Security group exposure", source: "AWS EC2", criterion: "CC6.1" },
] as const;

export type AutomatedScan = {
  assessment_id: string;
  completed_at: string;
  results: Partial<Record<(typeof awsChecks)[number]["id"], CheckResult>>
    & { s3_public_access?: CheckResult & Partial<Pick<ReturnType<typeof evaluateS3Evidence>, "evidence" | "evaluation">> };
};

export function scanChecks(scan: AutomatedScan | null) {
  return awsChecks.map((check) => ({ ...check, result: scan?.results[check.id] }));
}
