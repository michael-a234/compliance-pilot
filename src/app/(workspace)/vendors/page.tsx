import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { vendorItemStatus, vendorReviewWindow, vendorUuid, type VendorItem } from "@/lib/vendors/checklist";
import { EvidenceUpload, ItemForm, VendorForm } from "./forms";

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
    {selected && <Card><CardHeader><h2>{selected.name}</h2><p>{selected.service}</p></CardHeader>
      <div className="stack">{checklist.data.map((item) => <details key={item.id}>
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
    <Card><CardHeader><h2>Vendors</h2></CardHeader>
      {vendors.data.length ? <ul className="record-list">{vendors.data.map((row) => <li key={row.id}>
        <Link href={`/vendors?vendor=${row.id}`}>{row.name}</Link>{row.service && <span>{row.service}</span>}
      </li>)}</ul> : <p>No vendors yet.</p>}
    </Card>
    {editable && <Card><CardHeader><h2>Add vendor</h2></CardHeader><VendorForm /></Card>}
  </div>;
}
