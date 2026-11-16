# AWS readiness policy templates

The generator lives at `/policies`. Workspace owners select templates, fill shared and template-specific fields, and save a draft for each selection. The owner can edit, approve, and download each saved version as a branded HTML document. Open the export in a browser to print or save as PDF. Each document lists the evidence needed for the associated controls. Generating a policy does not mark a control complete.

Apply `20261115000100_policy_owner_writes.sql` before deploying the generator. The migration preserves stored policies and restricts draft creation and approval to workspace owners.

Each template uses the Compliance Pilot by Avero document style. The export uses a navy header, a blue accent, the company name, and consistent numbered sections. The saved policy is editable before approval.

Every policy starts with this cover block.

**{{policy_title}}**<br>
{{company_name}} · {{policy_version}}<br>
Owner {{policy_owner}} · Approver {{approver}}<br>
Scope {{scope}} · Effective {{effective_date}} · Review {{review_cadence}}

The workspace supplies the company name. The owner completes or confirms the remaining fields. A generated policy records intended practices. The evidence listed for each template shows what reviewers can use to verify those practices in operation.

## Code of Conduct

**Supports SEC-01 · CC1.1**

Personnel must act honestly, protect company and customer information, disclose conflicts of interest, and use company systems only for authorized business purposes. Personnel must report suspected misconduct through {{reporting_channel}}. {{responsible_role}} reviews reports confidentially and prohibits retaliation for good-faith reporting.

Personnel acknowledge this code when they join and at {{acknowledgement_cadence}} thereafter. {{responsible_role}} retains acknowledgement records and follows up on overdue acknowledgements.

**Evidence to collect** Published code and dated acknowledgement records.

## Information Security and Communications Policy

**Supports SEC-02 · CC2.2**

{{security_owner}} maintains security procedures and publishes responsibilities in {{policy_location}}. Personnel receive security instructions during onboarding and when responsibilities or procedures change. Security announcements are distributed through {{communications_channel}}. Personnel report suspected incidents through {{incident_channel}}. The security owner records material communications and follows up with affected teams.

**Evidence to collect** Published responsibilities, onboarding communications, and dated security announcements.

## AWS Risk Assessment Policy

**Supports SEC-03 · CC3.2**

{{risk_owner}} runs the AWS risk checklist at {{assessment_cadence}} and after significant changes. Reviewers identify affected services, document existing controls, and score each risk using likelihood and impact from 1 to 3. Scores of 1–2 are low, 3–4 medium, and 6–9 high. Reviewers assign a treatment decision, an owner, and a due date for each identified risk. {{risk_approver}} approves risk acceptance and records the rationale and next review date.

**Evidence to collect** Completed checklist runs, scoring rationale, treatment decisions, and mitigation records.

## Control Monitoring Policy

**Supports SEC-04 · CC4.1**

{{monitoring_owner}} assigns an owner and review interval to each in-scope control. Control owners perform reviews at {{monitoring_cadence}}, record the result and supporting evidence in {{evidence_location}}, and escalate exceptions through {{escalation_channel}}. Each exception receives a remediation owner and due date. The monitoring owner reviews overdue actions at each scheduled review.

**Evidence to collect** Control ownership list, dated reviews, and tracked exceptions.

## AWS Access Control Policy

**Supports SEC-05 and SEC-06 · CC6.1 and CC6.2**

Production AWS access must use individually attributable identities and least-privilege roles. Privileged access requires MFA. {{access_approver}} approves access requests recorded in {{request_system}} before provisioning. {{access_owner}} reviews access at {{access_review_cadence}} and revokes access within {{revocation_window}} after notification of departure or loss of business need. Emergency access use must be time-limited, logged, and reviewed.

**Evidence to collect** MFA configuration, access approvals, role review records, and revocation tickets.

## AWS Security Logging and Incident Response Policy

**Supports SEC-07 · CC7.2**

{{logging_owner}} maintains AWS activity logging through CloudTrail for in-scope production accounts and retains records for {{retention_period}}. Logs must be restricted to authorized personnel. Alerts go to {{alert_destination}} for triage by {{triage_role}} within {{triage_window}}. Incident records must include investigation, containment decisions, and follow-up actions. Logging changes follow the production change procedure.

**Evidence to collect** CloudTrail configuration, retention settings, and sampled alert and incident records.

## Production Change Management Policy

**Supports SEC-08 · CC8.1**

Production changes must be recorded in {{change_system}} with scope, validation, and rollback instructions. An authorized reviewer other than the author approves the change before release. Emergency changes record the reason, authorization, and follow-up review within {{emergency_review_window}}. {{change_owner}} retains approval and deployment evidence.

**Evidence to collect** Sampled changes with approval, test results, deployment records, and emergency reviews.

## AWS S3 Data Protection Policy

**Supports AWS S3 safeguards under CC6.1**

{{storage_owner}} maintains account and bucket Public Access Block settings for the in-scope AWS environment. All four settings are required by default. {{exception_approver}} must approve a documented, time-limited exception with a business justification and compensating controls. Review dependencies before changing account-wide settings. In-scope buckets must have default encryption using {{encryption_standard}}. The storage owner reviews settings at {{verification_cadence}} and tracks exceptions in {{exception_location}}.

**Evidence to collect** Account and bucket protection settings, separate encryption evidence, and exception approvals. An S3 Public Access Block scan supports only the public access settings portion.
