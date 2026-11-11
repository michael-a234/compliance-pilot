# Compliance Pilot by Avero

Compliance Pilot by Avero is an Avero Safety application that helps small and medium-sized businesses assess readiness against selected SOC 2 Security Common Criteria. Readiness scores are planning indicators and carry no certification or audit opinion.

## Run the demo

Use Node.js 22.13 or later and npm.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the public landing page. Select **View Demo** to open the Northstar Labs workspace. The demo uses fictional, read-only fixtures in `src/lib/demo.ts`. The dashboard score is implemented controls divided by assessed controls in the current snapshot. Historical scores and evidence metadata are illustrative. The demo requires no environment variables and writes no records to Supabase.

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

## Connect Supabase

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env.local` from the existing project settings, then restart the app. Both values are read only by the server. The `.env*` Git ignore rule covers `.env.local`. Serve production over HTTPS for the secure session cookies.

The local CLI configuration is in `supabase/config.toml`. Connection metadata is kept in the ignored `supabase/.temp/` directory. A new checkout needs an authenticated CLI account and a project link. Run these commands from the project directory, replacing `YOUR_PROJECT_REF` with the existing project reference.

```sh
npx --yes supabase@3.1.0 login
npx --yes supabase@3.1.0 link --project-ref YOUR_PROJECT_REF
npx --yes supabase@3.1.0 migration list --remote
npx --yes supabase@3.1.0 db push --remote --dry-run --skip-vault
```

After reviewing the pending migrations and target project, the migration command is

```sh
npx --yes supabase@3.1.0 db push --remote --skip-vault
```

This targets the linked hosted project and applies pending migration files in filename order. The selected SOC 2 control catalog is part of the second migration. Existing schemas that overlap these initial migrations need reconciliation before applying them. Migration history can be checked with the read-only `migration list` command.

After migration, use a confirmed email/password account from Supabase Authentication to test **Sign in** and sign-out. Organization members can open the assessment workspace. See [Assessment workspace](docs/assessments.md) for setup and testing.

The migrations initialize all 13 application tables and the eight-control catalog, create Auth-linked profiles, and configure organization-scoped RLS and a private `compliance-evidence` bucket. Company onboarding creates the organization and owner membership after the onboarding migration is applied. Members, admins, and owners can write organization records. Viewers have read-only access. Subscriptions and membership changes are managed by trusted server processes. Evidence object keys use `<organization-uuid>/<unique-file-name>`. Demo fixtures live exclusively in the application.

## Current MVP foundation

The public landing page links to the read-only demo and to registration. Signed-in organization members see their own dashboard and inventory records. Assessments supports real organization-scoped control reviews, with a separate read-only demo. Supabase email/password sign-in and sign-out are implemented. The database contains the foundation for customer records, including eight starter Security controls and organization-level access policies.

The MVP will focus on actual SOC 2 assessments and evidence, automated read-only AWS evidence collection, editable policy drafts from six templates, and simple risk and vendor tracking. The authenticated assessment workspace loads the eight existing controls for a member organization and displays automated check coverage and completed scan results. Later steps will connect real dashboard readiness and remediation, evidence upload and mapping, AWS collection, policy editing and export, and risk/vendor forms and filters. Keep all integration credentials in server-side environment variables.
AWS account connection setup and verification are documented in the [AWS integration guide](docs/aws-integration.md).

See the [authentication and onboarding guide](docs/authentication-onboarding.md) for Supabase email settings and local testing.

## Development and deployment workflow

1. Develop locally with `npm ci` and `npm run dev`. Keep local settings in `.env.local`.
2. Before pushing to the private GitHub repository, run `npm run build`, `npm run typecheck`, and `npm run lint`. Commit application code, migrations, and documentation.
3. Use the existing GitHub connection on the compliance-pilot Worker. Set the build command to npm run build:workers and the deploy command to npm run deploy:workers. See the [Cloudflare deployment guide](docs/cloudflare-deployment.md) for runtime settings and local verification.
