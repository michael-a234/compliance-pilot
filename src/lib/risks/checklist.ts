export const starterQuestions = [
  "Is privileged AWS access limited and protected by MFA?",
  "Are in-scope S3 buckets protected from unintended public access and encrypted?",
  "Does CloudTrail capture production activity, and are alerts reviewed?",
  "Are security group rules limited to required traffic?",
  "Are backups retained and restores tested?",
  "Are production changes reviewed and approved before deployment?",
];

export type RiskReview = {
  likelihood: number;
  impact: number;
  mitigation: string;
  owner: string;
  dueDate: string;
  status: "open" | "in_progress" | "done";
};

export type ChecklistItem = { question: string; review: RiskReview | null; noRisk?: boolean };

export function riskScore(likelihood: number, impact: number) {
  if (![likelihood, impact].every((value) => Number.isInteger(value) && value >= 1 && value <= 3)) return null;
  const score = likelihood * impact;
  return { score, level: score >= 6 ? "High" : score >= 3 ? "Medium" : "Low" };
}
