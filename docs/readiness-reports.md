# SOC 2 readiness reports

The authenticated **Reports** page is available at `/reports`. **Download readiness report (HTML)** creates a self-contained, branded report from saved workspace records. Open the HTML file in a browser to read it, print it, or choose **Print → Save as PDF**. No new AWS scan is initiated.

## Contents

- Latest saved automated assessment: performed and unperformed technical checks, findings, remediation, collection dates, assessment reference, and S3 provenance.
- S3 details: account and bucket Public Access Block observations, all four flags, inventory completeness, API errors, and evaluation rule version. Missing configuration is a gap; access denial and incomplete coverage remain unknown.
- Policy inventory: all saved versions, latest-version labels, approval/draft/archived status, and saved dates. Policy bodies remain separate downloads.
- Risk checklists: saved responses, likelihood/impact scores, mitigation, owner, due dates, and status. Historical runs are identified separately; unreviewed questions are not scored.
- Vendor status: required information/documents, missing/expiring/expired states, due/review dates, and evidence filenames. File contents and private download URLs are not embedded.

The report describes preliminary readiness for selected SOC 2 Security criteria. It supplies no audit opinion, certification, overall compliance percentage, or guarantee of operating effectiveness. Policy approval and supplied vendor documents are organizational records, not independent verification. Manual control assessments are outside this report's current scope.

## Data and isolation

The report uses the existing `automated_assessment_scans`, `policies`, `risk_checklist_runs`, `vendors`, and `vendor_checklist_items` tables. No schema change is required. Queries use the signed-in user's Supabase client and RLS, with an additional organization filter on every source. Organization IDs supplied in URL parameters cannot override the active workspace. Report generation does not use a service key or import demo fixtures.

Downloads use attachment disposition, private/no-store caching, nosniff, and restrictive document CSP. All user-provided text is escaped. Queries paginate in batches of 250; more than 5,000 records in a source or any source query failure causes generation to fail rather than silently deliver a truncated or misleading report.

Each download rereads saved data. Collection dates and save dates can differ, and concurrent edits can occur during retrieval; this is a summary of saved records, not a transactionally consistent database backup. Review freshness before sharing. Treat downloaded reports as confidential.

## Testing

Run `npm run test:reports`, `npm run test:exports`, `npm run lint`, `npm run typecheck`, and `npm run build:workers`.

Report tests cover empty states, saved S3 account gaps and protected buckets, partial/denied evidence, no invented pass, text escaping, policy versions, risk history and scores, vendor expiry, excluded private metadata, pagination, tenant query filters, and failure handling.

For a browser check, sign in, visit `/reports`, download the HTML, and compare it with saved workspace records. Test a viewer and an account in another organization; each must receive only its own workspace data. Unsigned downloads must require sign-in. Check the document at desktop/mobile widths and with print styling. Use disposable fixtures for write-based tests and remove them afterward. Do not initiate a Northstar scan to test reporting.

Verified locally on November 18, 2026: five report unit/loader tests, four existing export tests, and fourteen authenticated browser checks passed. Browser checks covered sign-in, the downloaded document, saved policy/risk/vendor values, viewer access, foreign-organization access attempts, response caching headers, and mobile layout. Test fixtures were removed. Desktop and print layouts were visually inspected. TypeScript, lint, production Next.js build, and Cloudflare packaging passed.

A separate read-only hosted compatibility check rendered Northstar's existing saved S3 account gap, protected bucket observations, assessment reference, collection date, and policy inventory. It did not run a scan or create report/assessment records. Production routes have not yet been deployed or verified for this feature.
