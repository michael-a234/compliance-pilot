# Assessment workspace

Compliance Pilot by Avero now saves customer SOC 2 Security assessments in the existing hosted Supabase project.

## Using the workspace

1. Sign in with a confirmed Supabase email/password account.
2. Open **Assessments**. Accounts with membership see their organization. Accounts without membership see instructions to contact an administrator.
3. If you belong to several organizations, choose one using the organization buttons.
4. Create a named assessment, or open one of the saved assessments. The page resumes the most recently created assessment by default. The picker shows the 50 most recent assessments. A direct link can open an older assessment in your organization.
5. Choose a status and write notes for a control, then select **Save control**. Each control saves separately. Wait for the success message before leaving the page.
6. Refresh or return to Assessments to retrieve the saved work.

Members, admins, and owners can create and save assessments. Viewers can read the saved assessment. Progress measures the number of reviewed controls divided by eight. It measures assessment completion.

The customer dashboard uses organization records. Guests and signed-in users can explore the labeled read-only demo at `/demo`. Customer assessment queries use Supabase as their source of truth.

## Existing tables reused

- `organizations` and `organization_members` determine organization access and the user's role.
- `frameworks` and `controls` provide the SOC 2 Security catalog and SEC-01 through SEC-08.
- `assessments` stores the organization, framework, assessment name, creator, and timestamps.
- `assessment_findings` stores one saved review per assessment/control, including status, notes, creator, and last updated timestamp.
- `evidence` already links evidence to an assessment finding for future collection.

No schema migration is required. Newly created assessments use the existing `in_progress` lifecycle status. Missing finding rows are displayed as **Not assessed**. A finding is inserted on its first save and updated on later saves. Existing findings retain their original creator. Concurrent edits are checked against the database timestamp, so a stale form receives an error while keeping the user's draft on screen.

The interface translates the existing database status values as follows.

| Database value | Display label |
| --- | --- |
| `not_assessed` | Not assessed |
| `implemented` | Compliant |
| `partial` | Needs attention |
| `missing` | Insufficient evidence |
| `not_applicable` | Not applicable (existing record) |

An existing `not_applicable` value is preserved and can have its notes edited. New reviews offer the four requested MVP statuses. Notes are limited to 10,000 characters.

## Manual assessments and future AWS evidence

Every status in this workflow is labeled **Manual assessment · self-reported**. A manually selected **Compliant** status records the team's preliminary readiness assessment. This workflow requires no evidence uploads.

Future AWS evidence can use the existing path from a control to its assessment finding to its evidence records. A collector can attach a record to the same finding without replacing the team's manual status or notes. The future collector must retain evidence source and collection time and display its verification result separately. The current application makes no automated verification claim.

## Access and session handling

The existing cookie-based authentication is reused. The proxy refreshes sessions for sign-in and assessment requests. All assessment reads and writes happen on the server using the user's session and the publishable key.

Each save checks the authenticated user, organization membership and write role, assessment organization, and control/framework relationship. Existing Supabase RLS and composite foreign keys provide additional enforcement. A supplied organization or assessment ID never grants membership. The server compares update timestamps to reject stale saves. Administration keys are used only by the isolated integration-test fixture setup.

## Test the feature

Run the normal checks.

```sh
npm run build
npm run typecheck
npm run lint
npm start -- --hostname 127.0.0.1 --port 3187
```

In another terminal, run the authenticated integration tests.

```sh
node scripts/test-assessments.mjs
```

The test requires the app environment, a matching linked Supabase project, and an authenticated Supabase CLI account allowed to retrieve an administration key. The key stays in the test process memory. Tests create isolated confirmed test accounts and organizations, sign in through the app, and exercise real session-based server actions and RLS requests. Cleanup targets only the organization IDs, slugs, and user IDs created by the test run. Production customer records are outside those fixture IDs.

Manual checks can use a member, a viewer, and a user without membership. Create an assessment as the member, save each available status and notes, refresh, and resume it. Open the same control in two tabs, save one, then try saving the stale tab. Try another organization's assessment URL and confirm that it is unavailable. Verify the viewer can read without saving, the user without membership sees onboarding, and **View demo** shows sample records.

## Manual Supabase setup

After the onboarding migration is applied, confirmed users can create their own company and owner membership through onboarding. Administrators can also provision confirmed users, organizations, and `organization_members` records. Use the existing tables and assign `owner`, `admin`, `member`, or `viewer` as appropriate. The app shows onboarding until membership exists. This feature requires no new remote migration.

## Files changed

- `src/lib/assessments/types.ts` defines the shared types, status labels, and URL helpers.
- `src/lib/assessments/server.ts` loads organization-scoped records and checks membership.
- `src/app/assessments/page.tsx` renders the real workspace and the separate demo.
- `src/app/assessments/actions.ts` creates assessments and saves findings.
- `src/app/assessments/loading.tsx` and `error.tsx` provide loading and error states.
- `src/components/assessments/forms.tsx` provides editable controls and save feedback.
- `src/components/assessments/demo.tsx` contains the existing demo assessment data presentation.
- `src/components/workspace-shell.tsx` reuses the existing page shell with demo or organization labels.
- `src/components/sidebar.tsx` accepts the workspace name and account role.
- `src/app/(workspace)/layout.tsx` uses the shared shell.
- `src/app/(workspace)/[section]/page.tsx` leaves assessment handling to the dedicated route.
- `src/app/sign-in/page.tsx` and `actions.ts` link and redirect signed-in users to Assessments.
- `src/proxy.ts` refreshes assessment session cookies.
- `src/app/globals.css` adds styles for assessment forms and progress.
- `scripts/test-assessments.mjs` exercises actual authenticated HTTP actions and database access restrictions.
- `README.md` links to these instructions.
