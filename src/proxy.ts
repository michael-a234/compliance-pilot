import { NextResponse, type NextRequest } from "next/server";
import { securityHeaders } from "@/lib/security-headers";
import { createSupabaseClientWithCookies } from "@/lib/supabase/server";
import { createSignInCsrfToken, isSignInCsrfToken, signInCsrfCookie, signInCsrfCookieOptions } from "@/lib/sign-in-csrf";

function redirectWithSecurityHeaders(url: URL) {
  const response = NextResponse.redirect(url);
  for (const { key, value } of securityHeaders) {
    response.headers.set(key, value);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  let newCsrfToken: string | undefined;
  if ((pathname === "/sign-in" || pathname === "/onboarding") && request.method === "GET" &&
      !isSignInCsrfToken(request.cookies.get(signInCsrfCookie)?.value)) {
    newCsrfToken = createSignInCsrfToken();
    request.cookies.set(signInCsrfCookie, newCsrfToken);
  }
  let response = NextResponse.next({ request });
  const supabase = createSupabaseClientWithCookies({
    getAll: () => request.cookies.getAll(),
    setAll: (updates, headers) => {
      for (const { name, value } of updates) {
        request.cookies.set(name, value);
      }
      response = NextResponse.next({ request });
      for (const { name, value, options } of updates) {
        response.cookies.set(name, value, options);
      }
      for (const [name, value] of Object.entries(headers ?? {})) {
        response.headers.set(name, value);
      }
    },
  });

  if (pathname === "/assessments" && request.nextUrl.searchParams.get("demo") === "1") {
    return redirectWithSecurityHeaders(new URL("/demo/assessments", request.url));
  }
  const session = await supabase?.auth.getClaims();
  const publicAuthRoute = ["/sign-in", "/sign-up", "/reset-password"].includes(pathname) || pathname.startsWith("/auth/");
  if (!session?.data?.claims && !publicAuthRoute) {
    const redirectResponse = redirectWithSecurityHeaders(new URL("/sign-in", request.url));
    for (const cookie of response.cookies.getAll()) redirectResponse.cookies.set(cookie);
    response = redirectResponse;
  }
  response.headers.set("Cache-Control", "private, no-store");
  if (newCsrfToken) response.cookies.set(signInCsrfCookie, newCsrfToken, signInCsrfCookieOptions);
  return response;
}

export const config = { matcher: ["/sign-in", "/sign-up", "/reset-password", "/onboarding", "/dashboard", "/assessments", "/integrations", "/company-profile", "/policies", "/risk-register", "/risk-assessments", "/vendors/:path*", "/reports", "/settings", "/auth/:path*"] };
