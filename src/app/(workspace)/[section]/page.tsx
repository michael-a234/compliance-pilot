import { notFound } from "next/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import { navigation } from "@/lib/navigation";
import { requireWorkspace } from "@/lib/workspace";

const inventories = {
  policies: { table: "policies", columns: ["title", "status"], empty: "No policies yet." },
  "risk-register": { table: "risks", columns: ["title", "severity", "status"], empty: "No risks recorded." },
  vendors: { table: "vendors", columns: ["name", "service", "review_status"], empty: "No vendors recorded." },
} as const;

export async function generateMetadata({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  return { title: navigation.find(({ slug }) => slug === section)?.label };
}

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  const { client, organization, user } = await requireWorkspace();
  const item = navigation.find(({ slug }) => slug && slug === section);
  if (!item) notFound();
  const inventory = inventories[section as keyof typeof inventories];
  const records = inventory ? await client.from(inventory.table).select(inventory.columns.join(","))
    .eq("organization_id", organization.id).order("created_at", { ascending: false }).limit(50)
    .returns<Record<string, string | null>[]>() : null;
  const company = section === "company-profile" ? await client.from("organizations").select("*").eq("id", organization.id).single() : null;
  if (records?.error || company?.error) throw new Error("Unable to load organization records.");

  return <>
    <div className="page-intro"><h1>{item.label}</h1></div>
    {company?.data && <Card><CardHeader><h2>Organization details</h2></CardHeader><dl className="details">
      {["name", "website", "industry", "assessment_scope"].map((field) => <div key={field}><dt>{field.replaceAll("_", " ")}</dt><dd>{company.data[field] || "Not provided"}</dd></div>)}
    </dl></Card>}
    {inventory && <Card>
      <CardHeader><h2>{item.label}</h2></CardHeader>
      {records?.data?.length ? <div className="table-wrap"><table aria-label={item.label}>
        <thead><tr>{inventory.columns.map((column) => <th key={column} scope="col">{column.replaceAll("_", " ")}</th>)}</tr></thead>
        <tbody>{records.data.map((row, index) => <tr key={index}>{inventory.columns.map((column) => <td key={column}>{row[column]?.replaceAll("_", " ") || "—"}</td>)}</tr>)}</tbody>
      </table></div> : <p className="assessment-empty">{inventory.empty}</p>}
    </Card>}
    {section === "reports" && <Card className="empty"><h2>No reports generated</h2><p>Readiness report exports are coming soon.</p></Card>}
    {section === "settings" && <Card className="empty"><h2>Account</h2><p>{user.email}</p></Card>}
  </>;
}
