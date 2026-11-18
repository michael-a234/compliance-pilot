# CompliancePilot security findings and remediation

## November 17, 2026 assessment

ZAP 2.17.0 reported nine alert types for CompliancePilot across 32 observed endpoints. The risk totals were zero high, three medium, three low, and three informational. The supplied report does not establish authenticated coverage or include the original sitemap redirect response body. The operator also reported zero Gitleaks findings. The Gitleaks command, scan scope, and raw output were not supplied, and that result was not independently reproduced.

| ZAP finding | Code review and remediation |
| --- | --- |
| Content Security Policy missing on the landing page | Added an enforced CSP in `next.config.ts`. It restricts resource loading to the application's origin by default and prohibits objects, base URLs, and framing. Inline scripts and styles remain allowed for Next.js bootstrapping and application styles, so this is a baseline policy with limited inline-script protection. Eval is enabled only during local development. The two Stripe origins in `form-action` accommodate Checkout and Billing Portal redirects. |
| Clickjacking protection missing on the landing page | Added CSP `frame-ancestors 'none'` and `X-Frame-Options: DENY` on Next.js responses. |
| HSTS and content-type protection missing on a CSS asset | Added a one-year `Strict-Transport-Security` policy in production and `X-Content-Type-Options: nosniff` in Next.js. Added the same headers for `/_next/static/*` in `public/_headers` because Cloudflare can serve these files directly. HSTS is scoped to the responding host. |
| Absence of anti-CSRF tokens on sign-in | The form submits to a Next.js Server Action that calls Supabase password authentication. The installed Next.js action handler compares a supplied Origin host with the request Host or X-Forwarded-Host and rejects a mismatch before executing the action. The app config has no additional allowed origins. A missing Origin is logged and permitted by Next.js, so the conclusion is scoped to browser submissions carrying an Origin and assumes Cloudflare forwards the correct host. The scanner's token heuristic identifies no confirmed CSRF vulnerability in this flow. |
| Large sitemap redirect and possible sensitive content disclosure | Before the change, `/sitemap.xml` could match the dynamic workspace section route. The workspace layout requires authentication before rendering workspace content and redirects unauthenticated visitors to sign-in. The code review found no disclosure on this path. The original response body was unavailable for review. Added a dedicated route that returns an empty HTTP 404 outside the workspace layout. |
| Cache-control advisory on the landing page | The landing page renders public marketing content. Sign-in and matched workspace routes receive `Cache-Control: private, no-store` from the proxy. |
| Authentication request identified and modern web application detected | Informational observations that require no code change. |

References for the header configuration: [Next.js Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy) and [Cloudflare Workers static asset headers](https://developers.cloudflare.com/workers/static-assets/headers/).

## Deployment verification

The production Next.js build, type check, and lint for the changed TypeScript files passed. Local production HTTP checks verified the headers on `/`, `/sign-in`, and a CSS asset, private caching on `/sign-in`, and an empty 404 with no redirect on `/sitemap.xml`. The OpenNext Cloudflare build passed and included an exact copy of `public/_headers` in its static assets bundle.

On November 18, 2026, commit `a3ca50c` went live through Cloudflare's GitHub integration. Production HTTPS GET checks returned the following results.

| Request | Verified response |
| --- | --- |
| `/` | 200 with enforced CSP including `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000`, and `X-Content-Type-Options: nosniff`. |
| `/sign-in` | 200 with the same security headers and `Cache-Control: no-store, private`. |
| `/_next/static/css/5fabeea44c986ce8.css` | 200 with `Strict-Transport-Security: max-age=31536000` and `X-Content-Type-Options: nosniff`. |
| `/sitemap.xml` | 404 with a zero-byte response body and no `Location` header. |

The production checks covered HTTP responses. Browser sign-in and Stripe navigation were outside these checks.

## Follow-up ZAP scan

The follow-up screenshot shows five medium-risk alert types. The affected URLs, response evidence, and authenticated coverage were not visible in the screenshot.

| Finding | Evidence and remediation |
| --- | --- |
| Missing CSP and missing clickjacking header | Fresh production GETs to `/`, `/sign-in`, and `/demo` returned both protections. An unauthenticated GET to `/dashboard` returned a 307 to `/sign-in` without either header. The local code now applies the same headers to both proxy-generated redirects. Recheck `/dashboard` and `/assessments?demo=1` after deployment, then use a fresh ZAP session to identify any remaining affected HTML responses. |
| `script-src 'unsafe-inline'` | Confirmed on the enforced production policy. The landing page, sign-in, and demo responses contain inline Next.js bootstrap scripts. Pilot a per-response nonce in a Cloudflare preview, passing the nonce policy to Next.js during rendering and sending a stricter policy in report-only mode while the existing policy remains enforced. Verify hydration, Server Actions, and navigation before enforcing it. Next.js nonce rendering requires dynamic HTML, so evaluate the caching change for the public landing and demo pages. |
| `style-src 'unsafe-inline'` | Confirmed on the enforced production policy. Move the demo gauge and policy text inline style attributes to CSP-compatible rendering. Check generated framework markup and handle any remaining inline style elements with a nonce. Validate the preview with a self-only stylesheet policy and blocked inline style attributes before enforcing it. |
| Absence of anti-CSRF tokens | The ZAP rule checks HTML forms for recognized token fields. Export the affected URLs and form evidence so each state-changing action can be mapped to its server-side protection. For a form that needs an additional control, use a token bound to the session or a short-lived pre-authentication cookie and validate it before the mutation. Verify the existing Next.js origin check and production host forwarding before closing this as a scanner heuristic for any particular form. |

[Next.js nonce CSP guidance](https://nextjs.org/docs/app/guides/content-security-policy) · [ZAP anti-CSRF rule](https://www.zaproxy.org/docs/alerts/10202/)
