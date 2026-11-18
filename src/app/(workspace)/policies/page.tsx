import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { PolicyGenerator, PolicyEditor, type Policy } from "./policy-forms";

export const metadata = { title: "Policies" };

export default async function PoliciesPage() {
  const { client, organization, role } = await requireWorkspace();
  const { data, error } = await client.from("policies").select("id, title, body, version, status, updated_at")
    .eq("organization_id", organization.id).order("created_at", { ascending: false }).limit(50).returns<Policy[]>();
  if (error) throw new Error("Unable to load policies.");
  const owner = role === "owner";
  return <div className="stack">
    <div className="page-intro"><div><h1>Policies</h1><p>AWS and SOC 2 policy templates for {organization.name}.</p></div></div>
    {owner && <PolicyGenerator />}
    <Card><CardHeader><h2>Saved policies</h2></CardHeader>
      <div className="card-body stack">
      {!data.length && <p>No policies yet.</p>}
      {data.map((policy) => <PolicyEditor key={`${policy.id}:${policy.updated_at}`} policy={policy} owner={owner} company={organization.name} />)}
      </div>
    </Card>
  </div>;
}
