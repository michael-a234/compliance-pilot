"use client";

import { useActionState, useState } from "react";
import { manageAwsConnection, type ConnectionFeedback } from "@/app/integrations/actions";

const initial: ConnectionFeedback = { status: "idle", message: "" };

export function AwsConnectionForm({ organization, revision, ready }: {
  organization: string;
  revision: string;
  ready: boolean;
}) {
  const [result, action, pending] = useActionState(manageAwsConnection, initial);
  const [roleArn, setRoleArn] = useState("");
  const [submittedArn, setSubmittedArn] = useState("");
  return <form className="aws-form" action={action} onSubmit={() => setSubmittedArn(roleArn)}>
    <input type="hidden" name="organization" value={organization} />
    <input type="hidden" name="revision" value={revision} />
    {ready && <>
      <label htmlFor="aws-role-arn">{revision ? "Replacement IAM role ARN" : "IAM role ARN"}</label>
      <input id="aws-role-arn" name="roleArn" autoComplete="off" spellCheck={false} maxLength={2048}
        value={roleArn} onChange={(event) => setRoleArn(event.target.value)} disabled={pending} />
      <div className="aws-buttons">
        <button className="button" name="operation" value="test" disabled={pending || !roleArn.trim()}>Test connection</button>
        <button className="button primary" name="operation" value="save" disabled={pending || !roleArn.trim()}>Save connection</button>
      </div>
    </>}
    {revision && <div className="aws-buttons">
      {ready && <button className="button" name="operation" value="recheck" disabled={pending}>Check saved connection</button>}
      <button className="button" name="operation" value="disconnect" disabled={pending}>Disconnect account</button>
    </div>}
    {pending && <p role="status">Working on the AWS connection…</p>}
    {!pending && submittedArn === roleArn && result.message && <p className={result.status === "failed" ? "form-error" : "save-success"}
      role={result.status === "failed" ? "alert" : "status"}>
      {result.status === "failed" && <strong>Connection failed. </strong>}{result.message}
    </p>}
  </form>;
}
