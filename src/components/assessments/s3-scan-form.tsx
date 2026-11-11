"use client";

import { useActionState } from "react";
import { runS3Scan } from "@/app/assessments/actions";

export function S3ScanForm({ organization }: { organization: string }) {
  const [state, action, pending] = useActionState(runS3Scan, { message: "", success: false });
  return <form action={action}>
    <input type="hidden" name="organization" value={organization} />
    <button className="button primary" type="submit" disabled={pending}>{pending ? "Checking S3…" : "Run AWS S3 Scan"}</button>
    {pending && <p role="status">Reading AWS settings and preparing your assessment…</p>}
    {state.message && <p role={state.success ? "status" : "alert"}>{state.message}</p>}
    {state.success && !pending && <a href="#saved-s3-assessment">View saved automated assessment</a>}
  </form>;
}
