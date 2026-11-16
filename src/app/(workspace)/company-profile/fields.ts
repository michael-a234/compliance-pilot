export const profileFields = [
  { key: "name", label: "Company name", max: 120 },
  { key: "website", label: "Website", max: 500 },
  { key: "industry", label: "Industry", max: 120 },
  { key: "employee_count", label: "Employee count", max: 9 },
  { key: "headquarters", label: "Headquarters", max: 200 },
  { key: "description", label: "Company description", max: 2000 },
  { key: "assessment_scope", label: "Assessment scope", max: 2000 },
  { key: "security_contact", label: "Security contact email", max: 254 },
] as const;

export type Profile = Partial<Record<(typeof profileFields)[number]["key"], string | number | null>>;
