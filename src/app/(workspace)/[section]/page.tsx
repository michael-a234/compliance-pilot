import { notFound, redirect } from "next/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import { navigation } from "@/lib/navigation";
import { requireWorkspace } from "@/lib/workspace";

export async function generateMetadata({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  return { title: navigation.find(({ slug }) => slug === section)?.label };
}

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  if (section === "risk-register") redirect("/risk-assessments");
  if (section === "reports") redirect("/assessments");
  const { client, organization } = await requireWorkspace();
  const item = navigation.find(({ slug }) => slug && slug === section);
  if (!item) notFound();
  const company = section === "company-profile" ? await client.from("organizations").select("*").eq("id", organization.id).single() : null;
  if (company?.error) throw new Error("Unable to load organization records.");

  return <>
    <div className="page-intro"><h1>{item.label}</h1></div>
    {company?.data && <Card><CardHeader><h2>Organization details</h2></CardHeader><dl className="details">
      {["name", "website", "industry", "assessment_scope"].map((field) => <div key={field}><dt>{field.replaceAll("_", " ")}</dt><dd>{company.data[field] || "Not provided"}</dd></div>)}
    </dl></Card>}
  </>;
}
