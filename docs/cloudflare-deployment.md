# Cloudflare Workers deployment

Use the existing **compliance-pilot** Worker and its native GitHub integration. The repository is `michael-a234/compliance-pilot` and the production branch is `main`.

## Worker build settings

| Setting | Value |
| --- | --- |
| Repository | `michael-a234/compliance-pilot` |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run build:workers` |
| Deploy command | `npm run deploy:workers` |

Check these settings in **Workers & Pages → compliance-pilot → Settings → Builds** before approving a push to `main`. Wrangler authentication works, and the Workers API confirmed the Worker name and compatibility date. The cached OAuth credential received HTTP 403 from the Builds settings endpoint, so the table describes the required settings.

The repo uses OpenNext and Wrangler to build and deploy. `wrangler.jsonc` names the existing Worker and points `WORKER_SELF_REFERENCE` to that same name. OpenNext supports that binding for self-calls in revalidation paths. The current app uses default cache and queue settings and has no configured ISR queue. The binding is retained to match the integration's generated setup.

Protected workspace, onboarding, and Integrations routes are marked dynamic so a clean build does not prerender sign-in redirects before runtime bindings are available.

The compatibility date matches the existing Worker. It enables Node.js compatibility by default. The explicit `nodejs_compat` flag documents the adapter's requirement. OpenNext labels Next.js Node.js proxy support experimental. The local Workers regression suite exercises sign-in and protected routes.

## Runtime settings

Keep these in the existing Worker's **Variables and Secrets** settings. The build requires the Node/npm toolchain and the lockfile. This app reads Supabase and AWS settings at runtime. OpenNext can embed local .env file values in its build artifact. The Git build uses a clean checkout and production secrets belong in Worker runtime settings.

| Name | Setting |
| --- | --- |
| `APP_URL` | `https://compliancepilot.averosafety.com` when that domain is active |
| `SUPABASE_URL` | Existing Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key for the same project |
| `SUPABASE_SECRET_KEY` | Server secret for connection metadata, when needed |
| `AVERO_AWS_PRINCIPAL_ARN` | Avero runtime IAM role ARN after AWS authentication is ready |
| `AVERO_AWS_EXTERNAL_ID_SECRET` | Stable server secret, added when AWS authentication is ready |
| `AWS_REGION` | Optional STS region, defaulting to `us-east-1` |

Set the Supabase Site URL and email callback allowlist for the production origin before testing email flows. Company onboarding also requires the existing onboarding migration. [Authentication and onboarding](authentication-onboarding.md)

The AWS SDK uses the server's credential provider chain. Local AWS CLI profiles are unavailable to a deployed Worker. Keep AWS setup disabled until a trusted credential provider or an AWS-hosted broker can supply short-lived credentials and the STS flow has been tested. The account role and external ID alone do not provide runtime AWS credentials. [AWS SDK credential configuration](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)

## Local verification

```powershell
npm run build:workers
npm run typecheck
npm run lint
npm run preview:workers -- --port 3187
```

Run `node scripts/test-assessments.mjs` in a second terminal with the hosted test account prerequisites in the assessment guide. [Assessment workspace](assessments.md)

To validate the Worker package and bindings without uploading a deployment, run `npx wrangler deploy --dry-run` after the OpenNext build. Approve the GitHub push separately. Cloudflare's native integration will deploy the approved commit using the build and deploy settings above.
