import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { controls } from "@/lib/demo";
import { AssessmentNavigation } from "@/components/assessment-navigation";

export function DemoAssessment() {
  return <>
    <div className="page-intro"><div><h1>Assessments</h1><p>Explore the read-only demo assessment.</p></div></div>
    <AssessmentNavigation current="aws" demo />
    <div className="assessment-notice">
      <p>These are sample records. Sign in to save assessments for your organization.</p>
      <Link className="button" href="/sign-in">Sign in to your workspace</Link>
    </div>
    <Card>
      <CardHeader><h2>SOC 2 Security assessment · demo</h2></CardHeader>
      <div className="table-wrap">
        <table aria-label="Demo SOC 2 Security assessment">
          <thead><tr>{["Criterion", "Control area", "Assessed", "Implemented", "Requires attention"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{controls.map((control) => <tr key={control.criterion}>
            <th scope="row">{control.criterion}</th><td>{control.title}</td><td>{control.assessed}</td>
            <td>{control.implemented}</td><td>{control.assessed - control.implemented}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </Card>
  </>;
}
