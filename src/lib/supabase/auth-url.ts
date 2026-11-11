import "server-only";

export function authCallback(recovery = false) {
  const url = new URL("/auth/callback", process.env.APP_URL || "http://localhost:3000");
  if (recovery) url.searchParams.set("mode", "recovery");
  return url.toString();
}
