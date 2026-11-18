import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { vendorItemStatus, vendorReviewWindow, vendorUuid, type VendorItem } from "@/lib/vendors/checklist";
import { EvidenceUpload, ItemForm, VendorForm } from "./forms";
import { DownloadCsv } from "@/components/download-csv";
import { vendorCsvRows } from "@/lib/exports/checklists";
import { exportFilename } from "@/lib/exports/documents";

export const metadata = { title: "Vendor Tracker" };

export default async function VendorsPage({ searchParams }: PageProps<"/vendors">) {
  const { client, organization, role } = await requireWorkspace();
  const { vendor } = await searchParams;
  const editable = ["owner", "admin", "member"].includes(role);
  const vendorId = typeof vendor === "string" && vendorUuid.test(vendor) ? vendor : null;
  const [vendors, checklist] = await Promise.all([
    client.from("vendors").select("id,name,service").eq("organization_id", organization.id).order("name"),
    client.from("vendor_checklist_items").select("id,vendor_id,item_key,label,kind,required,details,due_on,expires_on,file_name")
      .eq("organization_id", organization.id).eq("vendor_id", vendorId ?? "00000000-0000-0000-0000-000000000000")
      .order("kind", { ascending: false }).order("label").returns<VendorItem[]>(),
  ]);
  if (checklist.error?.code === "PGRST205") return <Card><h1>Vendor Tracker</h1><p>The vendor checklist database setup is pending.</p></Card>;
  if (vendors.error || checklist.error) throw new Error("Could not load the vendor tracker.");
  const selected = vendors.data.find(({ id }) => id === vendor);
  const { today, soon } = vendorReviewWindow();
  const status = (item: VendorItem) => vendorItemStatus(item, today, soon);
  return <div className="stack">
    <div className="page-intro"><div><h1>Vendor Tracker</h1><p>Track vendor information, evidence, and renewal dates.</p></div></div>
    {selected && <Card><CardHeader><div><h2>{selected.name}</h2>{selected.service && <p>{selected.service}</p>}</div></CardHeader>
      <div className="card-body stack"><div className="organization-links">
        <Link className="text-button" href="/vendors">Back to vendors</Link>
        <DownloadCsv filename={exportFilename([organization.name, selected.name, "vendor-checklist", today], "csv")}
          rows={vendorCsvRows(organization.name, selected, checklist.data, today, soon)} />
      </div>
      <p className="last-updated">The CSV includes saved checklist information and evidence filenames. Save changes before downloading.</p>
      <div className="organization-links" aria-label="Vendor document status">
        {["Missing", "Due soon", "Expired"].map((label) => <Badge key={label} className={label === "Due soon" ? "status-partial" : "status-missing"}>{label} · {checklist.data.filter((item) =>
          item.kind === "document" && status(item).toLowerCase().includes(label.toLowerCase())).length}</Badge>)}
      </div>
      {editable && <details className="workspace-detail"><summary>Edit vendor details</summary><VendorForm vendor={selected} /></details>}
      {checklist.data.map((item) => <details className="workspace-detail" key={item.id}>
        <summary>{item.label} <Badge>{status(item)}</Badge></summary>
        <div className="stack">
          {(item.due_on || item.expires_on) && <p>{[
            item.due_on && `Due ${item.due_on}`, item.expires_on && `Expires or due for review ${item.expires_on}`,
          ].filter(Boolean).join(" · ")}</p>}
          {item.file_name && <a href={`/vendors/evidence?item=${item.id}`}>Download {item.file_name}</a>}
          {editable ? <><ItemForm item={item} />{item.kind === "document" && <EvidenceUpload item={item} />}</>
            : item.details && <p>{item.details}</p>}
        </div>
      </details>)}</div>
    </Card>}
    {!selected && <Card><CardHeader><h2>Vendors</h2></CardHeader>
      {vendors.data.length ? <ul className="record-list">{vendors.data.map((row) => <li key={row.id}>
        <Link href={`/vendors?vendor=${row.id}`}>{row.name}</Link>{row.service && <span>{row.service}</span>}
      </li>)}</ul> : <p>No vendors yet.</p>}
    </Card>}
    {!selected && editable && <Card><CardHeader><h2>Add vendor</h2></CardHeader><div className="card-body"><VendorForm /></div></Card>}
  </div>;
}
