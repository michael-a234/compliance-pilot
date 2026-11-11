# Authentication and company onboarding

Compliance Pilot by Avero opens on a public landing page. **Get Started** opens registration, **Sign In** opens the existing email/password sign-in, and **View Demo** opens the separate Northstar Labs sample workspace.

## User flow

1. Create an account at `/sign-up`. If email confirmation is enabled, follow the link in your inbox. With confirmation disabled, Supabase creates a session immediately.
2. Sign in. The app checks membership on the server and sends accounts without an organization to `/onboarding`. Members open `/dashboard`.
3. Enter a company name and an optional website starting with `https://` or `http://`. After saving, the dashboard shows the company and your signed-in email.
4. Open **Assessments**, create an assessment, and save a control review. The dashboard uses reviews from the latest SOC 2 assessment, recent evidence, and counts from the organization. Readiness measures compliant controls among applicable controls with saved reviews. Empty dashboards show an empty state.
5. Use **Account** to sign out. Signing back in opens the same organization. For accounts with several memberships, the dashboard opens the earliest membership. Assessments and Integrations retain their organization selectors.
6. Choose **Forgot password?** to request a reset. Follow the email link, save a new password, and sign in again.

## Database and authorization

The additive migration adds an optional `website` column to `organizations` and one database function, `create_company_workspace`. The app calls it with the signed-in user's session.

The function reads the user's ID from Supabase Auth and creates the company and its owner membership together in one transaction. If either insert fails, both roll back. It locks concurrent onboarding requests for the same user and returns an existing membership on retries. It generates a new organization ID and accepts only a company name and website.

Customer pages require a verified session and a membership. Reads are scoped to the selected organization with the existing RLS policies. The dashboard, company profile, inventories, reports, and settings use customer routes. Assessments and Integrations retain their existing authorization checks. Public demo pages use read-only fixtures.

Public routes include `/`, `/sign-up`, `/sign-in`, `/reset-password`, the email callback routes, and `/demo` with its sections. A password change requires an authenticated session. All customer pages redirect signed-out users to sign in. The previous demo assessment URL redirects to `/demo/assessments`.

## Supabase settings

1. Enable email/password authentication and new user signups in the hosted project. Set **Confirm email** according to your signup flow. Configure SMTP for delivery to your users.
2. Set **Authentication → URL Configuration → Site URL** to the app origin. In `.env.local` set `APP_URL=http://localhost:3000` for local development. Use the deployed HTTPS origin in production.
3. Allow the app callback URLs in Supabase. For local development add `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?mode=recovery`. Add the matching HTTPS URLs for deployment. The default email links use PKCE and should be opened in the browser that started the request.
4. To support email links opened in a different browser, use token-hash links in the Supabase templates. For **Confirm signup**, use `{{ .SiteURL }}/auth/confirm?type=email&token_hash={{ .TokenHash }}`. For **Reset password**, use `{{ .SiteURL }}/auth/confirm?type=recovery&token_hash={{ .TokenHash }}`. The page asks the user to continue before consuming the token. Keep the Site URL aligned with the intended environment. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)
5. Apply the onboarding migration once approved. The existing Supabase URL and publishable key are sufficient for the onboarding flow.

## Local testing

Run `npm run dev` and visit `http://localhost:3000`. Use a test inbox you control to check delivery, confirmation, and reset. Create a workspace, save a review, refresh, sign out, and sign back in. Check the owner membership in Supabase and use a second test user to verify isolation.

Run the production checks and integration tests from the project directory.

```powershell
npm run build
npm run typecheck
npm run lint
npm install --prefix node_modules/.avero-pg-check @electric-sql/pglite@0.5.16
node --test scripts/test-onboarding.mjs
npm start -- --hostname 127.0.0.1 --port 3187
```

In a second terminal, run `node scripts/test-assessments.mjs`. It creates isolated hosted test accounts, generates real Supabase confirmation and recovery links without sending mail, and removes the test fixtures afterward. It checks the hosted onboarding pending state or the full company creation flow depending on whether the migration is applied. The local PostgreSQL test exercises transaction rollback, owner creation, retries, and isolation.

## Verification results

- Production build, TypeScript, and lint passed. The landing page was checked in a browser.
- 65 hosted HTTP and Supabase checks passed using isolated test accounts. They covered route protection, organization data, saved assessments, sign-out and sign-in, email confirmation tokens, password recovery, and the dedicated demo. Test accounts and organizations were removed.
- The local PostgreSQL onboarding test passed company and owner creation, retry behavior, rejection of unauthorized access, and rollback when membership creation fails.
- The linked dry run listed only `20261110000400_company_onboarding.sql`. Hosted company creation awaits approval to apply it. Email delivery and a full inbox-driven registration and recovery run await the Supabase email settings and a controlled test inbox.

## Files changed

- `src/app/page.tsx` and `src/app/globals.css` add the public landing page and styling.
- `src/app/sign-up`, `src/app/sign-in`, `src/app/reset-password`, `src/app/auth`, `src/components/auth-card.tsx`, and `src/lib/supabase/auth-url.ts` provide registration, sign-in, confirmation, and recovery.
- `src/app/onboarding/page.tsx`, `src/lib/workspace.ts`, and `supabase/migrations/20261110000400_company_onboarding.sql` handle company creation and membership.
- `src/app/(workspace)`, `src/app/demo`, `src/components/sidebar.tsx`, and `src/components/workspace-shell.tsx` separate customer and demo views.
- `src/proxy.ts`, `src/app/assessments/page.tsx`, and `src/app/integrations/page.tsx` protect customer entry points.
- `scripts/test-onboarding.mjs` and `scripts/test-assessments.mjs` cover the migration and user flows. `.env.example`, the README, and the guides document setup.
