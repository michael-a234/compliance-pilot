import Link from "next/link";

export function AssessmentNavigation({ current, organization }: {
  current: "aws" | "risk"; organization?: string;
}) {
  const aws = organization ? `/assessments?organization=${organization}` : "/assessments";
  return <nav className="section-tabs" aria-label="Assessment sections">
    <Link href={aws} aria-current={current === "aws" ? "page" : undefined}>AWS Security Checks</Link>
    <Link href="/risk-assessments" aria-current={current === "risk" ? "page" : undefined}>Risk Assessments</Link>
  </nav>;
}
