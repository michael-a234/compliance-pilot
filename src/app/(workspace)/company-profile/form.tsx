"use client";

import { useActionState, useState } from "react";
import { saveProfile } from "./actions";
import { profileFields, type Profile } from "./fields";

export function CompanyForm({ profile, revision }: { profile: Profile; revision: string }) {
  const [message, action, pending] = useActionState(saveProfile, "");
  const [draft, setDraft] = useState(profile);
  return <form action={action} className="stack">
    <input type="hidden" name="revision" value={revision} />
    <div className="form-grid">
      {profileFields.map(({ key, label, max }) => {
        const props = { name: key, value: draft[key] ?? "", maxLength: max,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft({ ...draft, [key]: event.target.value }) };
        return <label key={key}>{label}
          {max === 2000 ? <textarea {...props} rows={3} /> : <input {...props} required={key === "name"} inputMode={key === "employee_count" ? "numeric" : undefined} />}
        </label>;
      })}
    </div>
    <div className="organization-links"><button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
      <button type="button" className="button" disabled={pending} onClick={() => setDraft(profile)}>Cancel changes</button></div>
    {message && <p role="status">{message}</p>}
  </form>;
}
