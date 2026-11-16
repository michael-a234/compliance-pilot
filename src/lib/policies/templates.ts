export const sharedPolicyFields = ["policy_owner", "approver", "scope", "effective_date", "review_cadence"] as const;

export function templateFields(body: string) {
  return [...new Set([...body.matchAll(/\{\{([a-z_]+)\}\}/g)].map((match) => match[1]))];
}

export function fieldLabel(field: string) {
  return field[0].toUpperCase() + field.slice(1).replaceAll("_", " ");
}

export const policyTemplates = [
  {
    "id": "conduct",
    "title": "Code of Conduct",
    "support": "SEC-01 · CC1.1",
    "body": "Personnel must act honestly, protect company and customer information, disclose conflicts of interest, and use company systems only for authorized business purposes. Personnel must report suspected misconduct through {{reporting_channel}}. {{responsible_role}} reviews reports confidentially and prohibits retaliation for good-faith reporting.\n\nPersonnel acknowledge this code when they join and at {{acknowledgement_cadence}} thereafter. {{responsible_role}} retains acknowledgement records and follows up on overdue acknowledgements.",
    "evidence": "Published code and dated acknowledgement records."
  },
  {
    "id": "communications",
    "title": "Information Security and Communications Policy",
    "support": "SEC-02 · CC2.2",
    "body": "{{security_owner}} maintains security procedures and publishes responsibilities in {{policy_location}}. Personnel receive security instructions during onboarding and when responsibilities or procedures change. Security announcements are distributed through {{communications_channel}}. Personnel report suspected incidents through {{incident_channel}}. The security owner records material communications and follows up with affected teams.",
    "evidence": "Published responsibilities, onboarding communications, and dated security announcements."
  },
  {
    "id": "aws-risk",
    "title": "AWS Risk Assessment Policy",
    "support": "SEC-03 · CC3.2",
    "body": "{{risk_owner}} runs the AWS risk checklist at {{assessment_cadence}} and after significant changes. Reviewers identify affected services, document existing controls, and score each risk using likelihood and impact from 1 to 3. Scores of 1–2 are low, 3–4 medium, and 6–9 high. Reviewers assign a treatment decision, an owner, and a due date for each identified risk. {{risk_approver}} approves risk acceptance and records the rationale and next review date.",
    "evidence": "Completed checklist runs, scoring rationale, treatment decisions, and mitigation records."
  },
  {
    "id": "monitoring",
    "title": "Control Monitoring Policy",
    "support": "SEC-04 · CC4.1",
    "body": "{{monitoring_owner}} assigns an owner and review interval to each in-scope control. Control owners perform reviews at {{monitoring_cadence}}, record the result and supporting evidence in {{evidence_location}}, and escalate exceptions through {{escalation_channel}}. Each exception receives a remediation owner and due date. The monitoring owner reviews overdue actions at each scheduled review.",
    "evidence": "Control ownership list, dated reviews, and tracked exceptions."
  },
  {
    "id": "access",
    "title": "AWS Access Control Policy",
    "support": "SEC-05 and SEC-06 · CC6.1 and CC6.2",
    "body": "Production AWS access must use individually attributable identities and least-privilege roles. Privileged access requires MFA. {{access_approver}} approves access requests recorded in {{request_system}} before provisioning. {{access_owner}} reviews access at {{access_review_cadence}} and revokes access within {{revocation_window}} after notification of departure or loss of business need. Emergency access use must be time-limited, logged, and reviewed.",
    "evidence": "MFA configuration, access approvals, role review records, and revocation tickets."
  },
  {
    "id": "logging",
    "title": "AWS Security Logging and Incident Response Policy",
    "support": "SEC-07 · CC7.2",
    "body": "{{logging_owner}} maintains AWS activity logging through CloudTrail for in-scope production accounts and retains records for {{retention_period}}. Logs must be restricted to authorized personnel. Alerts go to {{alert_destination}} for triage by {{triage_role}} within {{triage_window}}. Incident records must include investigation, containment decisions, and follow-up actions. Logging changes follow the production change procedure.",
    "evidence": "CloudTrail configuration, retention settings, and sampled alert and incident records."
  },
  {
    "id": "changes",
    "title": "Production Change Management Policy",
    "support": "SEC-08 · CC8.1",
    "body": "Production changes must be recorded in {{change_system}} with scope, validation, and rollback instructions. An authorized reviewer other than the author approves the change before release. Emergency changes record the reason, authorization, and follow-up review within {{emergency_review_window}}. {{change_owner}} retains approval and deployment evidence.",
    "evidence": "Sampled changes with approval, test results, deployment records, and emergency reviews."
  },
  {
    "id": "s3",
    "title": "AWS S3 Data Protection Policy",
    "support": "AWS S3 safeguards under CC6.1",
    "body": "{{storage_owner}} maintains account and bucket Public Access Block settings for the in-scope AWS environment. All four settings are required by default. {{exception_approver}} must approve a documented, time-limited exception with a business justification and compensating controls. Review dependencies before changing account-wide settings. In-scope buckets must have default encryption using {{encryption_standard}}. The storage owner reviews settings at {{verification_cadence}} and tracks exceptions in {{exception_location}}.",
    "evidence": "Account and bucket protection settings, separate encryption evidence, and exception approvals. An S3 Public Access Block scan supports only the public access settings portion."
  }
];
