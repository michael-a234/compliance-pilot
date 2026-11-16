import Link from "next/link";

export function AssessmentNavigation({ current, demo = false, organization }: {
  current: "aws" | "risk"; demo?: boolean; organization?: string;
}) {
  const base = demo ? "/demo" : "";
  const aws = organization ? `${base}/assessments?organization=${organization}` : `${base}/assessments`;
  return <nav className="section-tabs" aria-label="Assessment sections">
    <Link href={aws} aria-current={current === "aws" ? "page" : undefined}>AWS Security Checks</Link>
    <Link href={`${base}/risk-assessments`} aria-current={current === "risk" ? "page" : undefined}>Risk Assessments</Link>
  </nav>;
}
