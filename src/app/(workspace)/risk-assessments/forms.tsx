"use client";

import { useActionState, useState } from "react";
import { riskScore, starterQuestions, type ChecklistItem } from "@/lib/risks/checklist";
import { saveRun, saveTemplate, startRun } from "./actions";

export type Template = { id: string; title: string; questions: string[]; updated_at: string };
export type Run = { id: string; title: string; items: ChecklistItem[]; updated_at: string };

function Feedback({ message }: { message: string }) {
  return message && <p role="status">{message}</p>;
}

export function TemplateForm({ template }: { template?: Template }) {
  const [message, action, pending] = useActionState(saveTemplate, "");
  const [title, setTitle] = useState(template?.title ?? "AWS risk assessment");
  const [questions, setQuestions] = useState((template?.questions ?? starterQuestions).join("\n"));
  return <form action={action} className="stack control-form">
    {template && <><input name="template" type="hidden" value={template.id} /><input name="revision" type="hidden" value={template.updated_at} /></>}
    <label>Template name<input name="title" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
    <label>Questions (one per line)<textarea name="questions" rows={8} required maxLength={12300} value={questions}
      onChange={(event) => setQuestions(event.target.value)} /></label>
    <button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save template"}</button>
    <Feedback message={message} />
  </form>;
}

export function StartRun({ id }: { id: string }) {
  const [message, action, pending] = useActionState(startRun, "");
  return <form action={action}>
    <input name="template" type="hidden" value={id} />
    <button className="button primary" disabled={pending}>{pending ? "Starting…" : "Start assessment"}</button>
    <Feedback message={message} />
  </form>;
}

function ReviewItem({ item, index, editable }: { item: ChecklistItem; index: number; editable: boolean }) {
  const [likelihood, setLikelihood] = useState(item.review?.likelihood.toString() ?? "");
  const [impact, setImpact] = useState(item.review?.impact.toString() ?? "");
  const [mitigation, setMitigation] = useState(item.review?.mitigation ?? "");
  const [owner, setOwner] = useState(item.review?.owner ?? "");
  const [dueDate, setDueDate] = useState(item.review?.dueDate ?? "");
  const [status, setStatus] = useState<string>(item.review?.status ?? "open");
  const [noRisk, setNoRisk] = useState(item.noRisk ?? false);
  const score = riskScore(Number(likelihood), Number(impact));
  return <fieldset className="stack" disabled={!editable}>
    <legend>{index + 1}. {item.question}</legend>
    <label><input type="checkbox" name={`no-risk-${index}`} checked={noRisk}
      onChange={(event) => setNoRisk(event.target.checked)} /> No risk identified</label>
    {!noRisk && <>
    <div className="organization-links">
      <label>Likelihood<select name={`likelihood-${index}`} value={likelihood} onChange={(event) => setLikelihood(event.target.value)}>
        <option value="">Choose…</option><option value="1">1 · Unlikely</option><option value="2">2 · Possible</option><option value="3">3 · Likely</option>
      </select></label>
      <label>Impact<select name={`impact-${index}`} value={impact} onChange={(event) => setImpact(event.target.value)}>
        <option value="">Choose…</option><option value="1">1 · Minor</option><option value="2">2 · Moderate</option><option value="3">3 · Severe</option>
      </select></label>
      <output>{score ? `${score.score}/9 · ${score.level}` : "Unscored"}</output>
    </div>
    <label>Mitigation<textarea name={`mitigation-${index}`} maxLength={2000} value={mitigation} onChange={(event) => setMitigation(event.target.value)} /></label>
    <div className="organization-links">
      <label>Owner<input name={`owner-${index}`} maxLength={120} value={owner} onChange={(event) => setOwner(event.target.value)} /></label>
      <label>Due date<input name={`date-${index}`} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
      <label>Mitigation status<select name={`status-${index}`} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option>
      </select></label>
    </div>
    </>}
  </fieldset>;
}

export function RunForm({ run, editable }: { run: Run; editable: boolean }) {
  const [message, action, pending] = useActionState(saveRun, "");
  return <form action={action} className="stack control-form risk-fields">
    <input name="run" type="hidden" value={run.id} /><input name="revision" type="hidden" value={run.updated_at} />
    <p>Score each risk from 1 to 3 for likelihood and impact. Their product gives the risk level.</p>
    {run.items.map((item, index) => <ReviewItem key={index} item={item} index={index} editable={editable && !pending} />)}
    {editable && <button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save assessment"}</button>}
    <Feedback message={message} />
  </form>;
}
