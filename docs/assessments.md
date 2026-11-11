# Automated assessment workspace

Open **Assessments** from a signed-in organization. Users with several memberships can switch organizations. Viewers can read the same checks and results as other members. Organization owners and administrators manage AWS connections in **Integrations**.

The workspace shows the eight existing SOC 2 Security starter controls and the planned AWS checks. Organizations without a connection see a link to Integrations. A connected organization sees an empty state until its first scan completes. Scan execution will be enabled in a later release after a live AWS connection has been verified.

| Technical state | Meaning |
| --- | --- |
| Not checked | No result for this check in the latest scan |
| Passed | The technical rule passed |
| Failed | The rule detected a configuration issue |
| Unable to verify | Collection or evaluation could not reach a conclusion |
| Not automatable | This starter control needs organizational evidence outside the current AWS checks |

A result applies to one technical rule. Overall control readiness also requires organizational evidence.

| AWS check | Related Security criterion | Starter control coverage |
| --- | --- | --- |
| S3 public access | CC6.1 | Supporting criterion evidence |
| S3 default encryption | CC6.1 | Supporting criterion evidence |
| IAM account security | CC6.1 | Partial evidence for SEC-05, privileged authentication |
| Security group exposure | CC6.1 | Supporting criterion evidence |
| CloudTrail logging | CC7.2 | Partial evidence for SEC-07, security monitoring |

SEC-01 through SEC-04, SEC-06, and SEC-08 need evidence of employee acknowledgement, security communications, risk treatment, assigned control ownership and schedules, access approvals and removals, or authorized production changes. SEC-05 also needs proof of MFA coverage across privileged access. SEC-07 also needs alert triage procedures and records.

The future collector will use temporary AWS credentials, evaluate the configuration, and publish a completed scan with the result, finding, suggested action, and collection timestamp for each check. It can link stored artifacts through the existing organization-scoped assessment, finding, and evidence relationships. A dedicated server-written scan row holds technical verdicts because the historical tables allow members to write their own assessments. The app reads the latest completed scan using the user's session. The dashboard reports check counts and does not derive a readiness percentage from manual reviews or partial AWS coverage.

Existing assessments, findings, and evidence stay in Supabase. The customer interface removes the manual review forms and uses only automated scan records for check metrics. The public demo remains separate.

Migration `20261110000500_automated_assessments.sql` adds the scan table and a function that exposes only AWS connection status to an organization member. Apply it after approval. Until it is applied, the app shows that assessment setup is pending. No customer credentials or AWS calls are required to render the catalog.

Run `npm run build`, `npm run typecheck`, `npm run lint`, and `npm run build:workers`. To run authenticated regressions, start the app on loopback port 3187 and run `node scripts/test-assessments.mjs` against the linked Supabase project. The script creates isolated confirmed test users and organizations and removes them afterward. The new RPC and scan write permission checks require the migration. Use a separate test project when validating schema changes before approval.
