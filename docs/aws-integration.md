# AWS connection setup

Compliance Pilot by Avero connects one commercial AWS account per organization. An organization owner or administrator manages the connection from **Integrations**.

## How the connection works

An IAM role is a named set of permissions that AWS can give to a temporary session. The customer creates a role in their account. Its trust policy grants a specific Avero runtime role permission to assume it across accounts.

The external ID identifies the organization in the role assumption request. Avero generates a stable ID for each organization from a server-side secret. The customer copies that ID into the role trust policy. AWS checks it when Avero requests a session, helping prevent a request for one organization from using another organization's role. The external ID appears in the setup instructions for authorized admins. It is an identifier, while the server secret used to generate it stays private. [AWS third-party role guidance](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html)

## Configure the Avero server

1. Create or identify a dedicated IAM role controlled by Avero and attach it to the application runtime. Use temporary workload credentials provided by the hosting environment. The AWS SDK resolves credentials on the server through its Node.js credential provider chain. A local test can use an AWS profile that assumes the same approved role. [AWS SDK credential configuration](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)
2. Give that runtime role an identity policy with `sts:AssumeRole` scoped to the exact customer role ARNs Avero is approved to connect. Keep the external ID condition in each customer's trust policy. For the external ID probes to exercise that trust policy, the Avero identity policy should allow calls to the approved ARN regardless of the supplied external ID.
3. Set `AVERO_AWS_PRINCIPAL_ARN` to the actual Avero runtime IAM role ARN, including its path if present. Set `AVERO_AWS_EXTERNAL_ID_SECRET` to a stable, randomly generated server secret with at least 32 bytes of entropy. Store the same secret across all application instances. Changing it requires updating customer trust policies before rechecking connections.
4. Set `SUPABASE_SECRET_KEY` to a server-only secret key for the existing Supabase project. Keep the project's existing URL and publishable key for user authentication. Optionally set `AWS_REGION` for the STS endpoint. The default is `us-east-1`.
5. Restart the app and open **Integrations** as an organization owner or admin. The trust policy becomes available after the server verifies the configured Avero role identity with STS.

### Local configuration

For local development, use an AWS CLI role profile that assumes the Avero runtime role. The source profile can use an existing AWS IAM Identity Center login. The runtime role must trust the approved source identity, and that source identity must have permission to assume the runtime role. Add a profile to the AWS CLI config using the actual role ARN and source profile name. [AWS CLI role profile setup](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-role.html)

```ini
[profile YOUR_RUNTIME_PROFILE]
role_arn = YOUR_AVERO_RUNTIME_IAM_ROLE_ARN
source_profile = YOUR_APPROVED_SOURCE_PROFILE
```

If the source profile uses IAM Identity Center, run `aws sso login --profile YOUR_APPROVED_SOURCE_PROFILE`. Then run `aws sts get-caller-identity --profile YOUR_RUNTIME_PROFILE` and confirm the account and assumed-role name match the Avero runtime role. Set the profile name in the app environment. For a deployed app with a workload role, the hosting runtime supplies the AWS session.

Keep the existing `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Add the settings below, replacing the placeholders with your actual values. Obtain the secret key from **Settings → API Keys** in the same Supabase project. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

```dotenv
SUPABASE_SECRET_KEY=YOUR_SUPABASE_SERVER_SECRET_KEY
AVERO_AWS_PRINCIPAL_ARN=YOUR_AVERO_RUNTIME_IAM_ROLE_ARN
AVERO_AWS_EXTERNAL_ID_SECRET=YOUR_GENERATED_HEX_SECRET
AWS_PROFILE=YOUR_RUNTIME_PROFILE
AWS_REGION=us-east-1
```

Generate the external ID secret locally using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Save its output in the server environment. The app derives the customer-facing external ID from this secret and the organization ID. Copy the external ID from the generated trust policy when setting up the customer role.

Start with `npm run dev`. Sign in as a user assigned the owner or admin role in your Supabase organization. If the organization or membership needs to be created, follow the existing account setup steps. [Assessment workspace](assessments.md)

## Create the customer role

1. Sign in to the AWS account you want to connect. Open **IAM → Roles → Create role**.
2. Choose **Custom trust policy**. Copy the policy shown under **Set up the AWS IAM role** in the app. It names the verified Avero IAM role as the principal and uses `StringEquals` on `sts:ExternalId` with the organization-specific ID.
3. Continue through permissions with no permission policies attached. Connection verification only uses `sts:GetCallerIdentity`, which requires no permission grant. The temporary verification session also carries a policy denying resource actions. Future collection permissions will be introduced separately for the specific read APIs needed. [AWS GetCallerIdentity reference](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html)
4. Give the role a recognizable name, such as `AveroEvidence`, and create it. Open the role details and copy its **ARN**, the identifier beginning with `arn:aws:iam::`.
5. Have the Avero operator authorize that exact ARN in the runtime role policy. Paste the ARN into **Integrations**. Choose **Test connection**, then **Save connection**. Saving checks AWS again before it records a connected state.

On the Avero runtime role, open **Permissions → Add permissions → Create inline policy**. Use the JSON editor and scope the permission to the copied customer role ARN.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "sts:AssumeRole",
    "Resource": "YOUR_CUSTOMER_IAM_ROLE_ARN"
  }]
}
```

## What the server verifies

The server validates the customer ARN, verifies its own runtime role identity, and asks STS to assume the customer role with the organization external ID. It requests a 15-minute session. The server also checks that AWS denies requests without the ID and with an incorrect ID. It uses the temporary session to call `GetCallerIdentity` and compares the returned account and role session ARN with the requested role.

**Test connection** reports the result without saving a record. **Save connection** writes the result only after verification. **Check saved connection** updates the connection status and retains the last successful timestamp if AWS denies or times out on a later check. **Disconnect account** removes the saved connection from Avero. To revoke future assumptions at AWS, remove the Avero trust statement or delete the customer role in IAM.

Temporary AWS credentials stay in memory for the verification request. The app displays the AWS account ID, connection status, and last successful check to authorized admins. The saved role ARN and server secrets remain server-side. Access denial, invalid or expired runtime credentials, and timeouts return plain-language messages.

## Database changes

The hosted schema inspection found 13 existing application tables and no integration table. The additive migration creates `aws_connections`, keyed by organization ID, with the customer role ARN, derived account ID, connection status, last check timestamps, and a revision used to reject stale updates. It references the existing `organizations` and `organization_members` tables.

The table has RLS enabled and direct access revoked. Two database functions callable by the server service role check the signed-in actor's organization membership. They restrict access to owners and admins and check the revision on writes, so a late verification cannot recreate a disconnected connection. User sessions cannot submit their own connected status to the database.

Preview the migration on the linked project.

```powershell
npx --yes supabase@3.1.0 db push --remote --dry-run --skip-vault
```

Hosted migration history records `20261110000300_aws_connections.sql` as applied. All seven columns, the organization foreign key, RLS, and the server-only read/write permissions were verified on the linked project.

## Testing

Run build, TypeScript, and lint.

```powershell
npm run build
npm run typecheck
npm run lint
```

Install PGlite in an ignored directory and run the STS and database tests. The test-only PostgreSQL runtime is separate from the app's dependencies.

```powershell
npm install --prefix node_modules/.avero-pg-check @electric-sql/pglite@0.5.16
node --experimental-strip-types --conditions=react-server --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test scripts/test-aws-sts.mjs scripts/test-aws-storage.mjs
```

The STS tests use mocked AWS responses. The database tests apply the migration locally and check client privileges, admin authorization, cross-organization isolation, failed checks, disconnection, and stale writes.

Run the authenticated assessment and Integrations page regression tests with the built app on port 3187. See the assessment guide for test account setup and cleanup behavior. [Assessment workspace](assessments.md)

```powershell
npm start -- --hostname 127.0.0.1 --port 3187
```

In a second terminal:

```powershell
node scripts/test-assessments.mjs
```

Once the prerequisites are configured, use a real customer test role to verify Test, Save, Check saved connection, and Disconnect. Check that an incorrect external ID causes verification to fail and that a second organization cannot see the saved connection.

## Verification results

- Production build, TypeScript, and lint passed.
- Seven mocked STS tests and one local PostgreSQL migration and isolation test passed.
- All 51 authenticated checks passed against the hosted database. This covered the 40 assessment checks, four Integrations page authorization checks, and seven deployed AWS storage checks. The Integrations page reached the hosted read function with an in-memory test key. Browser sessions were denied direct table and function access. Isolated test accounts and organizations were removed.
- The guest page showed **Not connected**. The compiled browser bundles contained neither the STS verifier nor the server secret variable names.
- The hosted migration is applied. Live STS verification awaits the verified Avero runtime role, server settings, and customer trust setup.

## Files changed

- `src/app/integrations/page.tsx`, `actions.ts`, and `error.tsx` add the AWS page and connection actions.
- `src/components/aws/connection-form.tsx` and `src/app/globals.css` add the connection form and styles.
- `src/lib/aws/sts.ts` and `connections.ts` handle STS verification, organization authorization, and storage.
- `src/proxy.ts` and `src/app/(workspace)/[section]/page.tsx` wire the dedicated route into the existing app.
- `supabase/migrations/20261110000300_aws_connections.sql` adds connection storage and access functions.
- `.env.example`, `package.json`, and `package-lock.json` document server settings and add the AWS STS SDK.
- `scripts/test-aws-sts.mjs`, `scripts/test-aws-storage.mjs`, and `scripts/test-assessments.mjs` cover STS validation, database isolation, and authenticated page access.
- `README.md` links to this guide.

## Next development stage

Reuse the saved role and organization external ID to request a separate temporary session scoped to the first evidence collector. Start with S3 public access and encryption configuration. Then extend collection to CloudTrail logging, IAM account security, and EC2 security groups. Publish the technical results in a server-written completed scan, including source, collection time, findings, and remediation. Link stored artifacts through the existing assessment finding and evidence records. Historical manual reviews stay in Supabase and do not contribute to automated metrics. The scan table and membership-scoped connection status require the pending automated assessments migration. See the [assessment workspace guide](assessments.md) for the result model and control mapping.
