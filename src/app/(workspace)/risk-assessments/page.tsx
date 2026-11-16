import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { RunForm, StartRun, TemplateForm, type Run, type Template } from "./forms";
import { AssessmentNavigation } from "@/components/assessment-navigation";
import { DownloadCsv } from "@/components/download-csv";
import { riskScore } from "@/lib/risks/checklist";

export const metadata = { title: "Risk Assessments" };

export default async function RiskAssessmentsPage({ searchParams }: PageProps<"/risk-assessments">) {
  const { client, organization, role } = await requireWorkspace();
  const params = await searchParams;
  const editable = ["owner", "admin", "member"].includes(role);
  const [templates, runs] = await Promise.all([
    client.from("risk_checklist_templates").select("id,title,questions,updated_at")
      .eq("organization_id", organization.id).order("created_at", { ascending: false }).returns<Template[]>(),
    client.from("risk_checklist_runs").select("id,title,created_at")
      .eq("organization_id", organization.id).order("created_at", { ascending: false }),
  ]);
  if (templates.error?.code === "PGRST205" || runs.error?.code === "PGRST205") {
    return <Card><h1>Risk Assessments</h1><p>The checklist workspace is awaiting its database migration.</p></Card>;
  }
  if (templates.error || runs.error) throw new Error("Unable to load risk assessments.");
  const selectedTemplate = templates.data.find(({ id }) => id === params.template);
  const runId = runs.data.find(({ id }) => id === params.run)?.id;
  const run = runId ? await client.from("risk_checklist_runs").select("id,title,items,updated_at")
    .eq("organization_id", organization.id).eq("id", runId).maybeSingle<Run>() : null;
  if (run?.error) throw new Error("Unable to load this assessment.");
  return <div className="stack risk-fields">
    <div className="page-intro"><div><h1>Risk Assessments</h1><p>Reuse AWS checklists to score risks and track mitigations.</p></div></div>
    <AssessmentNavigation current="risk" />
    {run?.data && <Card><CardHeader><h2>{run.data.title}</h2></CardHeader>
      <div className="card-body stack"><div className="organization-links"><Link className="text-button" href="/risk-assessments">Back to risk assessments</Link>
        <DownloadCsv filename="risk-assessment.csv" rows={[["Question", "Result", "Likelihood", "Impact", "Score", "Mitigation", "Owner", "Due date", "Mitigation status"], ...run.data.items.map(({ question, review, noRisk }) => [
          question, noRisk ? "No risk identified" : review ? "Risk identified" : "Unreviewed", review?.likelihood ?? null, review?.impact ?? null,
          review ? riskScore(review.likelihood, review.impact)?.score ?? null : null, review?.mitigation ?? null, review?.owner ?? null, review?.dueDate ?? null, review?.status ?? null,
        ])]} /></div>
        <RunForm key={run.data.id} run={run.data} editable={editable} /></div></Card>}
    <Card><CardHeader><h2>Checklist templates</h2></CardHeader>
      {templates.data.length ? <ul className="record-list">{templates.data.map((template) => <li key={template.id}>
        <Link href={`?template=${template.id}`}>{template.title} · {template.questions.length} questions</Link>
      </li>)}</ul> : <p>No templates yet.</p>}
      {selectedTemplate && <div className="stack">
        <h3>{selectedTemplate.title}</h3>
        {editable ? <><StartRun id={selectedTemplate.id} /><TemplateForm key={selectedTemplate.id} template={selectedTemplate} />
          <Link href="/risk-assessments">Create another template</Link></>
          : <ol>{selectedTemplate.questions.map((question, index) => <li key={index}>{question}</li>)}</ol>}
      </div>}
      {!selectedTemplate && editable && <details open={templates.data.length === 0}>
        <summary>Build a checklist from the AWS starter</summary><TemplateForm />
      </details>}
    </Card>
    <Card><CardHeader><h2>Assessment runs</h2></CardHeader>
      {runs.data.length ? <ul className="record-list">{runs.data.map((item) => <li key={item.id}>
        <Link href={`?run=${item.id}`}>{item.title} · {new Date(item.created_at).toISOString().slice(0, 10)}</Link>
      </li>)}</ul> : <p>Start an assessment from a saved checklist.</p>}
    </Card>
  </div>;
}
