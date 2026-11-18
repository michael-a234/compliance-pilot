import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AuthCard } from "@/components/auth-card";
import { createSupabaseClient } from "@/lib/supabase/server";
import { workspaceSession } from "@/lib/workspace";
import { signOut } from "@/app/sign-in/actions";
import { signInCsrfCookie } from "@/lib/sign-in-csrf";

export const dynamic = "force-dynamic";

async function createCompany(form: FormData) {
  "use server";
  const client = await createSupabaseClient();
  const session = await client?.auth.getUser();
  if (!client || !session?.data.user) redirect("/sign-in");
  const name = form.get("company");
  const website = form.get("website");
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 || typeof website !== "string") redirect("/onboarding?error=invalid");
  let address: string | null = null;
  if (website.trim()) {
    try {
      const url = new URL(website.trim());
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048) throw new Error();
      address = url.href;
    } catch {
      redirect("/onboarding?error=invalid");
    }
  }
  const { error } = await client.rpc("create_company_workspace", { p_name: name.trim(), p_website: address });
  if (error) redirect(error.code === "PGRST202" ? "/onboarding?error=setup" : "/onboarding?error=failed");
  redirect("/dashboard");
}

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const session = await workspaceSession();
  if (!session) redirect("/sign-in");
  if (session.memberships.some(({ organization }) => organization)) redirect("/dashboard");
  const { error } = await searchParams;
  const csrfToken = (await cookies()).get(signInCsrfCookie)?.value;
  return <AuthCard title="Create your company workspace">
    <p>{session.user.email}</p>
    {error && <p className="form-error" role="alert">{error === "setup" ? "Workspace creation is awaiting database setup."
      : error === "invalid" ? "Enter a company name and an optional website starting with https://."
        : "Could not create your workspace. Try again."}</p>}
    <form className="auth-form" action={createCompany}>
      <label>Company name<input name="company" autoComplete="organization" required maxLength={120} /></label>
      <label>Company website (optional)<input name="website" type="url" autoComplete="url" placeholder="https://" maxLength={2048} /></label>
      <button className="button primary">Create workspace</button>
    </form>
    <form action={signOut}>
      <input type="hidden" name="csrfToken" value={csrfToken} />
      <button className="button">Sign out</button>
    </form>
  </AuthCard>;
}
