import Link from "next/link";
import { cookies } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { createSupabaseClient } from "@/lib/supabase/server";
import { signInCsrfCookie } from "@/lib/sign-in-csrf";
import { signIn, signOut } from "./actions";

export const metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const { error, reset } = await searchParams;
  const csrfToken = (await cookies()).get(signInCsrfCookie)?.value;
  const supabase = await createSupabaseClient(true);
  const session = await supabase?.auth.getClaims();
  const claims = session?.data?.claims;

  return <main className="auth-shell">
    <Card className="auth-card">
      <Link href="/" className="brand" aria-label="Compliance Pilot by Avero">
        <span className="brand-icon"><ShieldCheck size={23} /></span>
        <span className="brand-text">Compliance Pilot<span className="brand-attribution">by Avero</span></span>
      </Link>
      <h1>{claims ? "Your account" : "Account sign-in"}</h1>
      {reset === "1" && <p role="status">Password updated. Sign in with your new password.</p>}
      {error === "confirm" && <p className="form-error" role="alert">Confirm your email before signing in.</p>}
      {error === "link" && <p className="form-error" role="alert">This link is invalid or expired.</p>}
      {error === "invalid" && <p className="form-error" role="alert">Sign-in failed. Check your email and password and try again.</p>}
      {error === "sign-out" && <p className="form-error" role="alert">Sign-out failed. Try again.</p>}
      {error === "csrf" && <p className="form-error" role="alert">This form expired. Please try again.</p>}
      {claims ? <>
        <p>{claims.email ? `Signed in as ${claims.email}.` : "You are signed in."}</p>
        <Link className="button primary" href="/dashboard">Open workspace</Link>
        <form action={signOut}>
          <input type="hidden" name="csrfToken" value={csrfToken} />
          <button className="button" type="submit">Sign out</button>
        </form>
      </> : supabase ? <form className="auth-form" action={signIn}>
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="button primary" type="submit">Sign in</button>
      </form> : <p>Connect a Supabase project to enable account sign-in.</p>}
      {!claims && <div className="auth-links"><Link href="/reset-password">Forgot password?</Link><Link href="/sign-up">Create an account</Link></div>}
    </Card>
  </main>;
}
