import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";

function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function hasSupabaseConfig() {
  return supabaseConfig() !== null;
}

export function createSupabaseClientWithCookies(cookieMethods: CookieMethodsServer) {
  const config = supabaseConfig();
  if (!config) return null;

  return createServerClient(config.url, config.key, {
    cookies: cookieMethods,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    },
  });
}

export async function createSupabaseClient(readOnly = false) {
  if (!hasSupabaseConfig()) return null;
  const store = await cookies();

  return createSupabaseClientWithCookies({
    getAll: () => store.getAll(),
    setAll: (updates) => {
      // The proxy refreshes cookies before Server Components render.
      if (readOnly) return;
      for (const { name, value, options } of updates) {
        store.set(name, value, options);
      }
    },
  });
}
