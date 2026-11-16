import { Card, CardHeader } from "@/components/ui/card";
import { requireWorkspace } from "@/lib/workspace";
import { CompanyForm } from "./form";
import { profileFields, type Profile } from "./fields";

export const metadata = { title: "Company Profile" };

export default async function CompanyProfile() {
  const { client, organization, role } = await requireWorkspace();
  const result = await client.from("organizations").select("*").eq("id", organization.id).single<Profile & { updated_at: string }>();
  if (result.error) throw new Error("Unable to load company details.");
  const profile = result.data;
  const ready = Object.hasOwn(profile, "security_contact");
  const manager = ["owner", "admin"].includes(role);
  return <>
    <div className="page-intro"><div><h1>Company Profile</h1><p>Company details and the scope of your readiness work.</p></div></div>
    <Card><CardHeader><h2>{organization.name}</h2></CardHeader><div className="card-body">
      {ready && manager ? <CompanyForm profile={profile} revision={profile.updated_at} /> : <>
        {manager && !ready && <p className="status-note">Profile editing requires the company profile database update.</p>}
        <dl className="form-grid">{profileFields.filter(({ key }) => Object.hasOwn(profile, key)).map(({ key, label }) =>
          <div key={key}><dt>{label}</dt><dd>{profile[key] ?? "Not provided"}</dd></div>)}</dl>
      </>}
    </div></Card>
  </>;
}
