# Shareable exports

Policies download as self-contained HTML documents. They include the workspace company, policy title, version, approval status, last saved date in UTC, numbered section headings, and Avero branding. Open the file in a browser to read it, print it, or use Print → Save as PDF. Print styling uses A4 margins. Drafts are explicitly marked as pending approval. Unsaved edits must be saved before downloading.

Risk checklist CSVs include company, assessment title and ID, last saved timestamp, review result, likelihood, impact, calculated score and level, mitigation, owner, due date, and mitigation status. Unreviewed and no-risk responses retain their distinct meaning and blank scores.

Vendor checklist CSVs include company, vendor and service, status date, document/information requirements, missing/due/expiry status, due and review dates, evidence filename, and notes. Private storage paths and signed download URLs are excluded. Evidence documents remain available through the authenticated workspace.

CSVs use UTF-8 with a BOM for spreadsheet compatibility, CRLF record endings, and quoted fields. Embedded quotes and multiline notes are preserved. Formula-like text is prefixed with an apostrophe to reduce spreadsheet formula injection risk. Export filenames identify their company and assessment, vendor, or policy version/status.

## Verification

Run `npm run test:exports`, `npm run typecheck`, `npm run lint`, and `npm run build:workers`.

Local verification on November 17, 2026: four export tests passed; TypeScript, lint, the production Next.js build, and Cloudflare packaging passed. Headless Chrome downloaded risk and vendor CSVs using the actual DownloadCsv component and synthetic fixtures; both had the expected UTF-8 BOM. A sample policy rendered at desktop, mobile, and print sizes and was visually inspected. No customer records were used in those checks.

For a workspace check, save a policy draft and download it; edit it and confirm downloading is disabled until saved. Download a saved risk checklist and vendor checklist and compare their values with the saved workspace data. CSV exports reflect saved records; save pending form edits first. These changes require no database migration.
