"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { maxVendorEvidenceBytes, vendorEvidenceTypes, type VendorItem } from "@/lib/vendors/checklist";
import { createVendor, saveVendorItem } from "./actions";

export function VendorForm({ vendor }: { vendor?: { id: string; name: string; service: string | null } }) {
  const [message, action, pending] = useActionState(createVendor, "");
  const [name, setName] = useState(vendor?.name ?? "");
  const [service, setService] = useState(vendor?.service ?? "");
  return <form action={action} className="stack policy-fields">
    {vendor && <input name="vendor" type="hidden" value={vendor.id} />}
    <label>Vendor name<input name="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>Service<input name="service" maxLength={240} value={service} onChange={(e) => setService(e.target.value)} /></label>
    <div className="organization-links">
      <button className="button primary" disabled={pending}>{pending ? "Saving…" : vendor ? "Save vendor" : "Add vendor"}</button>
      {vendor && <button className="button" type="button" disabled={pending} onClick={() => { setName(vendor.name); setService(vendor.service ?? ""); }}>Cancel changes</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function ItemForm({ item }: { item: VendorItem }) {
  const [message, action, pending] = useActionState(saveVendorItem, "");
  const [details, setDetails] = useState(item.details);
  const [due, setDue] = useState(item.due_on ?? "");
  const [expires, setExpires] = useState(item.expires_on ?? "");
  const [required, setRequired] = useState(item.required);
  return <form action={action} className="stack control-form risk-fields">
    <input name="item" type="hidden" value={item.id} />
    <label><input name="required" type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required</label>
    <label>{item.kind === "information" ? "Vendor information" : "Notes"}<textarea name="details" maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
    <div className="organization-links">
      <label>Due date<input name="due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <label>Expiry or next review date<input name="expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
    </div>
    <button className="button" disabled={pending}>{pending ? "Saving…" : "Save item"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function EvidenceUpload({ item }: { item: VendorItem }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("evidence");
    if (!(file instanceof File) || !file.size || file.size > maxVendorEvidenceBytes) {
      setMessage("Choose a file up to 10 MB.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const search = new URLSearchParams({ item: item.id });
      const response = await fetch(`/vendors/evidence?${search}`, {
        method: "POST", body: file, headers: { "X-Evidence-Name": encodeURIComponent(file.name) },
      });
      const result = await response.json();
      setMessage(result.message);
      if (response.ok) {
        form.reset();
        router.refresh();
      }
    } catch {
      setMessage("Upload could not be verified. Refresh before retrying.");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={upload} className="stack">
    <label>{item.file_name ? "Replacement evidence" : "Private evidence"} <input type="file" name="evidence" accept={vendorEvidenceTypes.join(",")} required disabled={pending} /></label>
    <button type="submit" className="button" disabled={pending}>{pending ? "Uploading…" : item.file_name ? "Replace file" : "Upload file"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
