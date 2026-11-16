"use client";

import { useActionState, useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { fieldLabel, policyTemplates, sharedPolicyFields, templateFields } from "@/lib/policies/templates";
import { generatePolicies, updatePolicy } from "./actions";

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
    <form action={action} className="stack">
      <fieldset disabled={pending} className="stack"><legend>Available templates</legend>
        {policyTemplates.map((template) => <label key={template.id}>
          <input type="checkbox" name="template" value={template.id} checked={selected.includes(template.id)}
            onChange={(event) => select(event.target.checked ? [...selected, template.id] : selected.filter((id) => id !== template.id))} />
          {" "}{template.title} · {template.support}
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

function exportPolicy(policy: Policy) {
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(policy.title)}</title>
    <style>body{font:16px/1.55 system-ui;color:#111c30;max-width:760px;margin:48px auto;padding:0 24px}header{background:#111c30;color:white;border-bottom:5px solid #3664e8;padding:24px}article{white-space:pre-wrap}@media print{body{margin:0}}</style>
    <header>Compliance Pilot by Avero<h1>${escape(policy.title)}</h1><p>Version ${policy.version} · ${escape(policy.status)}</p></header>
    <article>${escape(policy.body)}</article></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${policy.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-v${policy.version}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PolicyEditor({ policy, owner }: { policy: Policy; owner: boolean }) {
  const [state, action, pending] = useActionState(updatePolicy, initial);
  const [body, setBody] = useState(policy.body);
  return <details>
    <summary>{policy.title} · v{policy.version} · {policy.status}</summary>
    {owner && policy.status === "draft" ? <form action={action} className="control-form stack">
      <input type="hidden" name="policy" value={policy.id} />
      <input type="hidden" name="revision" value={policy.updated_at} />
      <label>Policy text<textarea name="body" required rows={16} maxLength={32000} value={body}
        onChange={(event) => setBody(event.target.value)} /></label>
      <div className="organization-links">
        <button className="button" name="intent" value="save" disabled={pending}>Save draft</button>
        <button className="button primary" name="intent" value="approve" disabled={pending}>Approve policy</button>
      </div>
      {state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}
    </form> : <p style={{ whiteSpace: "pre-wrap" }}>{policy.body}</p>}
    <button type="button" className="button" onClick={() => exportPolicy(policy)}>Download saved policy</button>
  </details>;
}
