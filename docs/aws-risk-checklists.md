# AWS risk assessment checklists

Open **Risk Assessments** and save the starter checklist with any changes your workspace needs. The starter covers privileged access, S3 safeguards, CloudTrail, network exposure, backups, and change approvals. Add, remove, or rewrite questions before saving. Use **Start assessment** to copy a template into a new run. Later template edits affect future runs.

Mark an item **No risk identified** after reviewing it, or score likelihood and impact from 1 to 3. The product determines the level. Scores of 1–2 are low, 3–4 are medium, and 6–9 are high. Scored items require a mitigation, an owner, and a due date. Use the mitigation status to track the work through completion. Leave unreviewed items blank and reopen the run to continue.

Workspace owners, admins, and members can edit. Viewers can read runs and templates in their own organization. The checklist records support SEC-03 risk identification and treatment decisions.

Apply `20261115000200_aws_risk_checklists.sql` before deploying the workspace. The migration creates organization-scoped template and run tables. Existing risk register records stay in their original tables. Reviewers can reference them when building a checklist. Old workspace bookmarks redirect to **Risk Assessments**.
