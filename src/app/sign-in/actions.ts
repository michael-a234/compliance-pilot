"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";

export async function signIn(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    redirect("/sign-in?error=invalid");
  }

  const supabase = await createSupabaseClient();
  if (!supabase) redirect("/sign-in");
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) redirect(error.code === "email_not_confirmed" ? "/sign-in?error=confirm" : "/sign-in?error=invalid");
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createSupabaseClient();
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) redirect("/sign-in?error=sign-out");
  }
  redirect("/sign-in");
}
