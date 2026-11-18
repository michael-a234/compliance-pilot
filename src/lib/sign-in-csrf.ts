const secure = process.env.NODE_ENV === "production";

export const signInCsrfCookie = secure ? "__Host-cp-sign-in-csrf" : "cp-sign-in-csrf";
export const signInCsrfCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure,
  path: "/",
  maxAge: 60 * 60,
} as const;

export function isSignInCsrfToken(value: unknown): value is string {
  return typeof value === "string" && value.length === 64 && /^[a-f0-9]+$/.test(value);
}

export function createSignInCsrfToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
