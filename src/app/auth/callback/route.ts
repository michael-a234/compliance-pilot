import { redirect } from "next/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const recovery = params.get("mode") === "recovery";
  const client = await createSupabaseClient();
  if (code && client) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) redirect(recovery ? "/reset-password?mode=update" : "/dashboard");
  }
  redirect(recovery ? "/reset-password?error=link" : "/sign-in?error=link");
}
