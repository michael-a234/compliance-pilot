"use client";

import { useActionState, useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { fieldLabel, policyTemplates, sharedPolicyFields, templateFields } from "@/lib/policies/templates";
import { generatePolicies, updatePolicy } from "./actions";
import { exportFilename, policyDocument } from "@/lib/exports/documents";

export type Policy = { id: string; title: string; body: string; version: number; status: string; updated_at: string };
const initial = { ok: false, message: "" };

function PolicyField({ field, name = field }: { field: string; name?: string }) {
  const [value, setValue] = useState("");
  return <label>{fieldLabel(field)}
    <input name={name} required maxLength={500} type={field === "effective_date" ? "date" : "text"}
      value={value} onChange={(event) => setValue(event.target.value)} />
  </label>;
}

export function PolicyGenerator() {
  const [selected, select] = useState<string[]>([]);
  const [state, action, pending] = useActionState(generatePolicies, initial);
  return <Card><CardHeader><h2>Policy templates</h2><p>Select the policies you want to generate.</p></CardHeader>
    <form action={action} className="stack card-body">
      <fieldset disabled={pending} className="template-grid"><legend>Available templates</legend>
        {policyTemplates.map((template) => <label className="template-option" key={template.id}>
          <input type="checkbox" name="template" value={template.id} checked={selected.includes(template.id)}
            onChange={(event) => {
              if (event.target.checked) select([...selected, template.id]);
              else if (window.confirm("Remove this template and discard its entered details?")) select(selected.filter((id) => id !== template.id));
            }} />
          <span><strong>{template.title}</strong><small>{template.support}</small></span>
        </label>)}
      </fieldset>
      {selected.length > 0 && <div className="policy-fields stack">
        <fieldset disabled={pending} className="stack"><legend>Shared policy details</legend>
          {sharedPolicyFields.map((field) => <PolicyField key={field} field={field} />)}
        </fieldset>
        {policyTemplates.filter(({ id }) => selected.includes(id)).map((template) =>
          <fieldset key={template.id} disabled={pending} className="stack"><legend>{template.title}</legend>
            {templateFields(template.body).map((field) => <PolicyField key={field} field={field} name={`${template.id}.${field}`} />)}
          </fieldset>)}
        <button className="button primary" disabled={pending}>{pending ? "Generating…" : "Generate policy drafts"}</button>
      </div>}
      {state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}
    </form>
  </Card>;
}

function exportPolicy(policy: Policy, company: string) {
  const html = policyDocument(policy, company);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFilename([company, policy.title, `v${policy.version}`, policy.status], "html");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PolicyEditor({ policy, owner, company }: { policy: Policy; owner: boolean; company: string }) {
  const [state, action, pending] = useActionState(updatePolicy, initial);
  const [body, setBody] = useState(policy.body);
  return <details className="workspace-detail">
    <summary>{policy.title} · v{policy.version} · {policy.status}</summary>
    {owner && policy.status === "draft" ? <form action={action} className="control-form stack">
      <input type="hidden" name="policy" value={policy.id} />
      <input type="hidden" name="revision" value={policy.updated_at} />
      <label>Policy text<textarea name="body" required rows={16} maxLength={32000} value={body}
        onChange={(event) => setBody(event.target.value)} /></label>
      <div className="organization-links">
        <button className="button" name="intent" value="save" disabled={pending}>Save draft</button>
        <button className="button primary" name="intent" value="approve" disabled={pending}>Approve policy</button>
        <button className="button" type="button" disabled={pending || body === policy.body} onClick={() => {
          if (window.confirm("Discard unsaved edits to this policy?")) setBody(policy.body);
        }}>Discard changes</button>
      </div>
      {state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}
    </form> : <p style={{ whiteSpace: "pre-wrap" }}>{policy.body}</p>}
    <button type="button" className="button" disabled={pending || body !== policy.body} onClick={() => exportPolicy(policy, company)}>Download policy (HTML)</button>
    <p className="last-updated">Open the downloaded document in your browser to print or save as PDF.</p>
    {body !== policy.body && <p>Save your edits before downloading the policy.</p>}
  </details>;
}
