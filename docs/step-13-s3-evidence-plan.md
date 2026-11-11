# Step 13 — S3 Public Access Protection

**Status** Step 13.2 implemented and tested locally. Production rollout requires approval. Scope is one on-demand, read-only scan of general-purpose S3 buckets in the saved Northstar Labs AWS connection. The check supplies evidence for SOC 2 CC6.1. It evaluates configuration at collection time.

## Current architecture

The Worker uses a server-only HMAC client to call the Ohio Lambda Function URL. The broker supports `identity` and `connection`, verifies the HMAC over the protocol label, timestamp, UUID nonce and raw body, and reserves the nonce in DynamoDB with a conditional write before STS. The broker pins Northstar’s organization and role ARN. The existing connection verifier assumes the customer role with a deny-all session policy because it only checks identity. The Worker derives the organization external ID and stores connection metadata through server-only Supabase RPCs that check owner/admin membership and connection revision. The Worker rejects redirects.

The hosted schema has `assessments` for runs, `assessment_findings` for control reviews and `evidence` linked to findings through organization-scoped foreign keys. Member-level roles can edit manual findings and evidence. The separate `automated_assessment_scans` table has a composite foreign key to the assessment, organization-level read RLS, and server-only inserts. Assessments and Overview already read that table, and the check catalog already has `s3_public_access` mapped to CC6.1.

## Minimum Northstar IAM policy

Attach this proposed identity policy to `arn:aws:iam::561616790183:role/AveroComplianceReadOnly` only after approval. Account-level actions require `Resource: "*"`. Bucket configuration supports bucket ARN scope. The wildcard bucket ARN permits discovery of new buckets and the resource-account condition restricts configuration reads to buckets owned by Northstar. For a fixed pilot allowlist, replace the bucket ARN wildcard with the approved exact bucket ARNs and report excluded buckets as unverified. [S3 service authorization](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazons3.html) · [S3 policy keys](https://docs.aws.amazon.com/AmazonS3/latest/userguide/amazon-s3-policy-keys.html)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadAccountS3ProtectionAndInventory",
      "Effect": "Allow",
      "Action": ["s3:ListAllMyBuckets", "s3:GetAccountPublicAccessBlock"],
      "Resource": "*"
    },
    {
      "Sid": "ReadNorthstarBucketPublicAccessBlock",
      "Effect": "Allow",
      "Action": "s3:GetBucketPublicAccessBlock",
      "Resource": "arn:aws:s3:::*",
      "Condition": {
        "StringEquals": {"s3:ResourceAccount": "561616790183"}
      }
    }
  ]
}
```

| API | IAM action | Use |
| --- | --- | --- |
| S3 `ListBuckets` with `MaxBuckets` and `ContinuationToken` | `s3:ListAllMyBuckets` | Enumerate owned general-purpose buckets across regions. Use returned `Name` and `BucketRegion` as the metadata. Pagination needs no extra permission. |
| S3 Control `GetPublicAccessBlock` with verified customer `AccountId` | `s3:GetAccountPublicAccessBlock` | Read account protection once per scan. |
| Regional S3 `GetPublicAccessBlock` with `ExpectedBucketOwner` | `s3:GetBucketPublicAccessBlock` | Read bucket protection in the listed region and reject owner mismatch. |

If a region is absent or invalid, record it as unknown and mark the bucket unread. The MVP needs no `GetBucketLocation`, `HeadBucket`/`ListBucket`, object reads, ACL reads, policy reads, or writes. Add bucket-scoped `GetBucketLocation` only if real pilot evidence shows the paginated metadata is insufficient and the additional permission is approved. AWS service control policies, permissions boundaries and explicit denies can still prevent reads. Access errors need no extra permission and must remain visible as unknowns. [Paginated ListBuckets](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListBuckets.html) · [Account API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_control_GetPublicAccessBlock.html) · [Bucket API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetPublicAccessBlock.html)

Provider role access remains scoped to `sts:AssumeRole` for the exact Northstar role, the existing nonce table, and scoped logs. The new broker branch uses a separate STS session policy limited to the three reads above, preserving the existing deny-all policy for connection verification. Verify the assumed role ARN and account through STS before S3 collection. Keep sessions short and in Lambda memory. Preserve the customer role trust policy and external ID condition.

## Data flow and proposed API

1. An organization owner or admin starts the scan from Assessments. Resolve user and organization on the Worker, load the saved connection, require status `connected`, and capture its revision. Ignore client-supplied role, account, external ID, endpoints and bucket names. The Worker signs a server-generated request using the existing exact raw-body protocol. The connection must match Northstar’s configured broker allowlist.
2. Add one operation, `s3_public_access_v1`, with a strict body schema. Keep the two existing operations, response shapes, HMAC version and validation order. Require the expected organization and exact role, validate the external ID shape and scan UUID, and reserve a fresh nonce before external calls. Lambda uses the allowlisted role and validates the resulting identity, reads the account setting and inventory, then reads each bucket at its regional endpoint.
3. The Worker validates the response schema, scan ID, organization, account, bounds and timestamps. Evaluate the result server-side. Recheck current membership and the saved connection revision before publishing. A disconnect, role change or permission revocation during a scan must block publication. A new HMAC nonce authorizes each HTTP attempt. The scan ID identifies the logical run across retries.
4. Store and show the outcome using the existing Assessments and Overview paths. Keep connection health separate from S3 read permissions.

```json
{
  "operation": "s3_public_access_v1",
  "organization": "<organization UUID>",
  "scanId": "<server-generated UUID>",
  "roleArn": "<saved customer role ARN>",
  "externalId": "<server-derived organization external ID>"
}
```

The response contains only normalized observations and fixed error codes. An example shape follows. The IDs and bucket name are placeholders.

```json
{
  "schemaVersion": 1,
  "scanId": "<same scan UUID>",
  "organizationId": "<same organization UUID>",
  "awsAccountId": "<verified 12-digit account ID>",
  "collectedAt": "<UTC collection completion time>",
  "source": {
    "provider": "aws",
    "service": "s3",
    "collector": "avero-aws-broker",
    "operation": "s3_public_access_v1",
    "verifiedCustomerRoleArn": "<customer IAM role ARN>"
  },
  "inventory": {
    "state": "complete",
    "pagesRead": 1,
    "bucketsDiscovered": 1,
    "reason": null
  },
  "account": {
    "state": "observed",
    "api": "s3control:GetPublicAccessBlock",
    "observedAt": "<UTC observation time>",
    "flags": {
      "BlockPublicAcls": true,
      "IgnorePublicAcls": true,
      "BlockPublicPolicy": true,
      "RestrictPublicBuckets": true
    },
    "error": null
  },
  "buckets": [{
    "name": "<bucket name>",
    "region": "<AWS region from ListBuckets>",
    "regionSource": "s3:ListBuckets",
    "publicAccessBlock": {
      "state": "unknown",
      "api": "s3:GetPublicAccessBlock",
      "observedAt": "<UTC attempt time>",
      "flags": null,
      "error": {"code": "access_denied", "httpStatus": 403}
    }
  }]
}
```

Use `observed`, `missing`, and `unknown` for configuration observations. A flag is true, false, or null when omitted by the service. Use normalized codes such as `no_configuration`, `access_denied`, `bucket_not_found`, `region_unknown`, `throttled`, `timeout`, and `upstream_error`. Only the specific S3 missing-configuration error means `missing`. A bare 404 or a disappeared bucket remains unknown. Inventory states are `complete`, `partial`, and `unknown`, with a reason such as `limit_reached`, `timeout`, `pagination_error`, or `access_denied`. Optionally retain sanitized AWS request IDs in private evidence for support. Exclude AWS credentials, HMAC material, external IDs, authorization headers, raw upstream errors and continuation tokens from responses, persistence and logs. For signed collection requests, transport or identity failures use safe error responses. A successful transport may carry partial evidence.

## Evaluation

Evaluate the account observation and each bucket observation independently. Each scope passes only when all four flags are explicitly true. Any explicitly false flag or a confirmed missing configuration is a configuration gap at that scope. An unread scope or omitted flags with no observed failure are unable to verify. A permission failure must never imply that the settings are off or on.

Optionally show a separate, labeled account-plus-bucket protection view using a three-valued OR per flag. True at either observed scope implies that flag is protected at those two scopes. False requires known false at both scopes. Unknown remains unknown otherwise. This view does not change either scope’s verdict, and does not establish complete exposure or evaluate all organization policies, access points, ACLs or bucket policies. Use the account API’s observed values as returned, which can reflect organization policy inheritance. [S3 Block Public Access behavior](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)

For the strict MVP posture result, a confirmed gap yields `failed` with a separate incomplete-coverage warning when applicable. Otherwise, missing inventory coverage or unknown observations yield `unable_to_verify`. `passed` requires complete inventory and explicit passing settings at every applicable scope. A complete empty inventory has no applicable bucket-level verdict and still needs an independently passing account observation. A truncated inventory must never pass. Label findings “protection setting disabled,” “configuration missing,” or “could not verify.” The check does not establish that a bucket is public, private, or SOC 2 compliant.

## Assessment and evidence persistence

Use a new assessment ID per automated run. Never update a historical manual assessment, finding status, or notes. Publish a concise `results.s3_public_access` entry with the existing `status`, `checked_at`, `finding`, and `remediation` fields. Retain the bounded, versioned evidence payload in the same trusted scan JSON under that check, with coverage and rule version. This attaches findings and provenance to the assessment via the existing composite foreign key and avoids a new table for the MVP. Use a server-only transaction/RPC to recheck actor and connection revision, create the assessment and publish the scan together. Use the scan UUID as the assessment ID and handle retries idempotently. Prepare any RPC migration separately for approval. Until a new result is committed, an unsuccessful attempt should report its own outcome without silently presenting a previous result as current.

The catalog maps S3 to CC6.1 at the criterion level. SEC-05 concerns privileged authentication and should not receive an S3 finding that implies MFA was checked. If downloadable artifacts are needed later, add a dedicated S3 control or explicit automated-evidence link first. The existing `evidence.finding_id` can attach to a dedicated automated finding within that run once the mapping is approved. Existing evidence and Storage policies allow member edits and deletion, so a future artifact design must protect automated rows and objects with separate write authorization or integrity verification against a digest in the trusted scan. Keep automated verdicts in the server-written scan row.

## Security and request bounds

- Trigger scans through an authenticated server action with owner/admin authorization. Existing organization members, including viewers, may read their own results through RLS. Keep privileged Supabase calls server-side. Pin the organization, customer account, role ARN and Lambda URL. Use AWS regional endpoints derived from validated AWS metadata. Do not accept a URL, region override, continuation token or caller-supplied bucket name from the browser.
- Preserve the current signature comparison, 30-second age limit, 5-second future tolerance, 4 KiB request cap, non-forwarding redirect behavior and DynamoDB conditional write with 120-second nonce retention. Reused signed requests return 409. A nonce store outage fails closed. The public Function URL still consumes invocation capacity for unsigned calls. Keep its concurrency limit and monitoring.
- Start with `MaxBuckets=25`, up to four pages, at most 100 buckets, four concurrent regional reads and a 15-second total broker deadline inside the existing Lambda and Worker timeouts. Allow one bounded retry for transient throttles or network failures if time remains. Never retry permission or missing-config errors. Stop on repeated tokens and flag partial coverage. Deduplicate bucket names and reject inconsistent metadata. Bound broker responses to 128 KiB and persisted evaluated JSON to 192 KiB. Revisit limits after pilot timings.
- Enforce one active scan per organization with a short server-side lease or equivalent atomic guard and a minimum interval between scans. Release or expire the lease after failures. If durable rate limits or atomic publication need database changes, seek approval before applying a migration. Record only request/scan IDs, stage, sanitized error code, counts and timing in logs. Keep bucket names and account inventory in tenant-scoped evidence. AWS inventory is a point-in-time observation and may change between calls.

## Implementation and acceptance

1. Implement the broker operation and evaluator behind local tests. Test pagination through an empty final page, repeated tokens, missing regions, owner checks, malformed payloads, false/null flag combinations, missing configurations, access denial, throttle, deadline, inventory caps and empty inventories. Test the old identity/connection operations, signature tampering, timestamp expiry, concurrent replay, wrong tenant/role, missing nonce store and redirect rejection.
2. Add the Worker action and persistence. Test spoofed client identifiers, viewer trigger denial, member/viewer reads, cross-organization RLS, forbidden direct inserts, duplicate logical scan IDs, failed commits, changed membership/connection revisions and unchanged historical records. Run the Lambda bundle and Workers build, TypeScript, lint, and authenticated integration checks.
3. After separate policy and deployment approval, use Northstar’s saved connection for a small live scan. Compare sanitized counts and flags against Northstar’s S3 console or customer-account CLI for at least one approved bucket. Include a bucket in another region if available and use a small page size to exercise real pagination when inventory permits. Verify the same signed request gets 409 on replay and that the existing connection check still succeeds. Verify that the organization can see the stored result and another organization cannot. Do not disable live protection to create negative test cases. Use fixtures or an explicitly approved isolated test bucket.
4. Accept the pilot when the expected AWS account and organization are confirmed, the three approved APIs supply enough evidence, missing and partial observations remain explicit, a replay is rejected, historical manual reviews remain intact, and the Assessments and Overview views display the persisted technical result. Defer scheduled scans and other AWS checks.

## Step 13.2 local implementation

- Lambda now accepts the signed `s3_public_access_v1` operation. Existing identity and connection operations keep their behavior. The S3 branch verifies the assumed account and role before reading S3 with a scoped session. The collector uses returned bucket regions, retains safe partial results and keeps session credentials inside Lambda. The Worker verifies the returned scan, organization, role and account before evaluating the four flags independently for each scope.
- Assessments starts scans only for owners and admins and only when `AVERO_AWS_S3_SCAN_ENABLED=true`. The server uses the verified saved connection and derives the external ID. The additive `20261111000100_s3_scan_publication.sql` migration adds a private 60-second lease and service-only RPCs. Publication rechecks membership and connection revision and writes both rows atomically. Historical manual reviews, the privileged-authentication control and the existing evidence table retain their existing records. The evidence snapshot lives in `automated_assessment_scans.results.s3_public_access` and is mapped to CC6.1 through the existing catalog.
- The 128 KiB response cap applies to Lambda and Worker transport. The 192 KiB storage cap includes the normalized observations and their derived per-bucket verdicts. The scan has no separate downloadable artifact or combined account-plus-bucket verdict. Failed transport or identity checks leave the preceding published result intact and report the new attempt's failure separately.
- AWS documents `s3:ResourceAccount` as an S3 bucket-owner condition. Apply it only to `s3:GetBucketPublicAccessBlock` on bucket ARNs and send `ExpectedBucketOwner` on each API call. Keep the inventory and account-level permissions in their separate wildcard statement. AWS warns that broad resource-owner restrictions can interfere with services that need AWS-owned buckets. This proposal limits the condition to the one bucket read, and an absent condition key fails the allow. Explicit denies or account guardrails can still block the request. The API covers general-purpose buckets. Validate the exact policy in the Northstar pilot before relying on it. [AWS bucket ownership conditions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/amazon-s3-policy-keys.html) · [Bucket Public Access Block API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetPublicAccessBlock.html)

## Local test results and rollout

- Passed 11 broker tests and eight STS tests. Coverage includes existing HMAC and STS behavior, tenant and role checks, empty and paginated inventory, the four flags, missing configuration, permission failures, throttling, and incomplete coverage.
- Passed the database regression script on disposable PostgreSQL with all migrations and local Auth and Storage test scaffolding. It verified owner/admin initiation, viewer restrictions, organization read isolation, direct-write restrictions, stale connection revision rejection, atomic and idempotent publication, rejection of an incomplete pass, and preservation of manual review data.
- Passed TypeScript, lint, Lambda packaging, the Next.js production build and the OpenNext Workers build. Live S3 calls and hosted Supabase authorization remain to be verified.
- After approval, review and apply the Northstar read-only policy, apply the additive migration, deploy the Lambda bundle, deploy the Worker through its existing Git integration, then enable `AVERO_AWS_S3_SCAN_ENABLED`. Verify the first Northstar scan against the AWS console and confirm its evidence is visible only within the organization. Verify the existing connection and replay behavior during the pilot.
