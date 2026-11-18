"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { isSignInCsrfToken, signInCsrfCookie } from "@/lib/sign-in-csrf";
import { createSupabaseClient } from "@/lib/supabase/server";

async function requireSignInCsrf(formData: FormData) {
  const store = await cookies();
  const expected = store.get(signInCsrfCookie)?.value;
  const submitted = formData.get("csrfToken");
  if (!isSignInCsrfToken(expected) || !isSignInCsrfToken(submitted) ||
      !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(submitted, "hex"))) {
    redirect("/sign-in?error=csrf");
  }
}

export async function signIn(formData: FormData) {
  await requireSignInCsrf(formData);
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

export async function signOut(formData: FormData) {
  await requireSignInCsrf(formData);
  const supabase = await createSupabaseClient();
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) redirect("/sign-in?error=sign-out");
  }
  redirect("/sign-in");
}
