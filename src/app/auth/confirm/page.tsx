import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { createSupabaseClient } from "@/lib/supabase/server";

async function confirm(form: FormData) {
  "use server";
  const token = form.get("token");
  const type = form.get("type");
  const recovery = type === "recovery";
  const client = await createSupabaseClient();
  if (client && typeof token === "string" && (type === "email" || recovery)) {
    const { error } = await client.auth.verifyOtp({ token_hash: token, type });
    if (!error) redirect(recovery ? "/reset-password?mode=update" : "/dashboard");
  }
  redirect(recovery ? "/reset-password?error=link" : "/sign-in?error=link");
}

export default async function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash: token, type } = await searchParams;
  if (typeof token !== "string" || (type !== "email" && type !== "recovery")) redirect("/sign-in?error=link");
  return <AuthCard title={type === "recovery" ? "Continue password reset" : "Confirm your email"}>
    <form action={confirm}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="type" value={type} />
      <button className="button primary">Continue</button>
    </form>
  </AuthCard>;
}
