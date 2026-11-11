export const statusOptions = [
  { value: "not_assessed", label: "Not assessed" },
  { value: "implemented", label: "Compliant" },
  { value: "partial", label: "Needs attention" },
  { value: "missing", label: "Insufficient evidence" },
] as const;

export type AssessmentStatus = (typeof statusOptions)[number]["value"] | "not_applicable";
export type Organization = { id: string; name: string };
export type Membership = { organization_id: string; role: "owner" | "admin" | "member" | "viewer" };
export type Assessment = {
  id: string;
  organization_id: string;
  framework_id: string;
  name: string;
  status: string;
  created_at: string;
};
export type Control = { id: string; code: string; criterion: string; title: string; description: string };
export type Finding = {
  id: string;
  control_id: string;
  status: AssessmentStatus;
  notes: string | null;
  updated_at: string;
};
export type SaveState = {
  success: boolean;
  message: string;
  updatedAt: string;
  savedStatus: AssessmentStatus;
  savedNotes: string;
};
export type CreateState = { message: string };

export const starterCodes = ["SEC-01", "SEC-02", "SEC-03", "SEC-04", "SEC-05", "SEC-06", "SEC-07", "SEC-08"];

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function statusLabel(status: AssessmentStatus) {
  return statusOptions.find(({ value }) => value === status)?.label ?? "Not applicable (existing record)";
}

export function assessmentUrl(organizationId: string, assessmentId?: string) {
  const params = new URLSearchParams({ organization: organizationId });
  if (assessmentId) params.set("assessment", assessmentId);
  return `/assessments?${params}`;
}
