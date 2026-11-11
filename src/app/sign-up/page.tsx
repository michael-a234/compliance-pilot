import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { createSupabaseClient } from "@/lib/supabase/server";
import { authCallback } from "@/lib/supabase/auth-url";
import { workspaceSession } from "@/lib/workspace";

export const metadata = { title: "Create an account" };

async function signUp(form: FormData) {
  "use server";
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || !email.trim() || typeof password !== "string" || password.length < 8) redirect("/sign-up?error=invalid");
  const client = await createSupabaseClient();
  if (!client) redirect("/sign-up?error=unavailable");
  const { data, error } = await client.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: authCallback() } });
  if (error) redirect("/sign-up?error=failed");
  redirect(data.session ? "/dashboard" : "/sign-up?sent=1");
}

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  if (await workspaceSession()) redirect("/dashboard");
  const { error, sent } = await searchParams;
  return <AuthCard title="Create your account">
    {sent === "1" ? <p role="status">Check your inbox for a confirmation link, then return to sign in.</p> : <>
      {error && <p role="alert" className="form-error">{error === "unavailable" ? "Registration is temporarily unavailable." : "Could not create an account. Check your email and use a password with at least eight characters."}</p>}
      <form className="auth-form" action={signUp}>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
        <button className="button primary">Create account</button>
      </form>
    </>}
    <Link className="card-link" href="/sign-in">Already have an account? Sign in</Link>
  </AuthCard>;
}
