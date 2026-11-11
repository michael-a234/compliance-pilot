"use client";

import { useActionState, useState } from "react";
import { createAssessment, saveFinding } from "@/app/assessments/actions";
import { Badge } from "@/components/ui/badge";
import { statusLabel, statusOptions, type Control, type Finding, type SaveState } from "@/lib/assessments/types";

export function CreateAssessmentForm({ organizationId }: { organizationId: string }) {
  const [state, action, pending] = useActionState(createAssessment, { message: "" });
  return <form action={action} className="assessment-create">
    <input type="hidden" name="organizationId" value={organizationId} />
    <label>Assessment name<input name="name" defaultValue="SOC 2 Security readiness" required maxLength={120} disabled={pending} /></label>
    <button type="submit" className="button primary" disabled={pending}>{pending ? "Creating…" : "Create assessment"}</button>
    {state.message && <p className="form-error" role="alert">{state.message}</p>}
  </form>;
}

export function ControlForm({ organizationId, assessmentId, control, finding, readOnly }: {
  organizationId: string;
  assessmentId: string;
  control: Control;
  finding?: Finding;
  readOnly: boolean;
}) {
  const initial: SaveState = {
    success: false, message: "", updatedAt: finding?.updated_at ?? "",
    savedStatus: finding?.status ?? "not_assessed", savedNotes: finding?.notes ?? "",
  };
  const [state, action, pending] = useActionState(saveFinding, initial);
  const [status, setStatus] = useState(initial.savedStatus);
  const [notes, setNotes] = useState(initial.savedNotes);
  const dirty = status !== state.savedStatus || notes !== state.savedNotes;
  const date = state.updatedAt ? new Date(state.updatedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC" : "No saved review";

  return <section className="card control-card" aria-labelledby={`control-${control.id}`}>
    <div className="control-heading">
      <div><span className="control-code">{control.code} · {control.criterion}</span><h2 id={`control-${control.id}`}>{control.title}</h2></div>
      <Badge className={`assessment-status status-${state.savedStatus}`}>{statusLabel(state.savedStatus)}</Badge>
    </div>
    <p className="control-description">{control.description}</p>
    <p className="manual-label">Manual assessment · self-reported</p>
    <form action={action} className="control-form">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="controlId" value={control.id} />
      <input type="hidden" name="updatedAt" value={state.updatedAt} />
      <label htmlFor={`status-${control.id}`}>Assessment status</label>
      <select id={`status-${control.id}`} name="status" value={status} disabled={readOnly || pending}
        onChange={(event) => setStatus(event.target.value as SaveState["savedStatus"])}>
        {statusOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        {initial.savedStatus === "not_applicable" && <option value="not_applicable">Not applicable (existing record)</option>}
      </select>
      <label htmlFor={`notes-${control.id}`}>Assessment notes</label>
      <textarea id={`notes-${control.id}`} name="notes" rows={3} value={notes} maxLength={10000} disabled={readOnly || pending}
        onChange={(event) => setNotes(event.target.value)} placeholder="Describe your current security practices or what needs attention." />
      <div className="control-save-row">
        <span className="last-updated">Last updated <time dateTime={state.updatedAt || undefined}>{date}</time></span>
        {!readOnly && <button className="button primary" type="submit" disabled={pending || !dirty}>{pending ? "Saving…" : "Save control"}</button>}
      </div>
      {dirty && !pending && <p className="save-hint">Unsaved changes</p>}
      {state.message && <p role={state.success ? "status" : "alert"} className={state.success ? "save-success" : "form-error"}>{state.message}</p>}
    </form>
  </section>;
}
