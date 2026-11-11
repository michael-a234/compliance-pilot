import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { createSupabaseClient } from "@/lib/supabase/server";
import { authCallback } from "@/lib/supabase/auth-url";

export const metadata = { title: "Reset password" };

async function requestReset(form: FormData) {
  "use server";
  const email = form.get("email");
  const client = await createSupabaseClient();
  if (!client || typeof email !== "string" || !email.trim()) redirect("/reset-password?error=request");
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: authCallback(true) });
  if (error && (error.status === 429 || (error.status ?? 0) >= 500)) redirect("/reset-password?error=request");
  redirect("/reset-password?sent=1");
}

async function updatePassword(form: FormData) {
  "use server";
  const password = form.get("password");
  const client = await createSupabaseClient();
  const session = await client?.auth.getUser();
  if (!client || !session?.data.user) redirect("/reset-password?error=link");
  if (typeof password !== "string" || password.length < 8 || password !== form.get("confirmation")) {
    redirect("/reset-password?mode=update&error=password");
  }
  const { error } = await client.auth.updateUser({ password });
  if (error) redirect("/reset-password?mode=update&error=update");
  await client.auth.signOut({ scope: "local" });
  redirect("/sign-in?reset=1");
}

export default async function ResetPage({ searchParams }: PageProps<"/reset-password">) {
  const { mode, sent, error } = await searchParams;
  const client = mode === "update" ? await createSupabaseClient(true) : null;
  const session = await client?.auth.getUser();
  if (mode === "update" && !session?.data.user) redirect("/reset-password?error=link");
  return <AuthCard title={mode === "update" ? "Choose a new password" : "Reset your password"}>
    {error && <p role="alert" className="form-error">{error === "link" ? "This link is invalid or expired. Request a new one."
      : error === "password" ? "Enter matching passwords with at least eight characters."
        : error === "update" ? "Could not change your password. Try a different password or request a new link."
          : "Unable to request a reset right now. Try again shortly."}</p>}
    {sent === "1" ? <p role="status">If the account exists, a password reset link will arrive by email.</p>
      : mode === "update" ? <form action={updatePassword} className="auth-form">
        <label>New password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
        <label>Confirm password<input name="confirmation" type="password" minLength={8} autoComplete="new-password" required /></label>
        <button className="button primary">Update password</button>
      </form> : <form action={requestReset} className="auth-form">
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <button className="button primary">Send reset link</button>
      </form>}
    <Link className="card-link" href="/sign-in">Back to sign in</Link>
  </AuthCard>;
}
