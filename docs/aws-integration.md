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

### Production on Cloudflare Workers

Set these under **Workers & Pages → compliance-pilot → Settings → Runtime variables and secrets → Production**. Deploy the Worker version that contains the bindings. Build variables are unavailable to the running Worker.

| Binding | Type | Value |
| --- | --- | --- |
| `SUPABASE_URL` | Text | Existing Avero production project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Existing binding | Publishable key for the same project |
| `APP_URL` | Text | `https://compliancepilot.averosafety.com` |
| `SUPABASE_SECRET_KEY` | Secret | A server-only `sb_secret_…` key from **Settings → API Keys** in the same Supabase project |
| `AVERO_AWS_PRINCIPAL_ARN` | Text | `arn:aws:iam::036600650647:role/AveroComplianceRuntime` |
| `AVERO_AWS_EXTERNAL_ID_SECRET` | Secret | Stable, randomly generated secret with at least 32 bytes of entropy |
| `AWS_REGION` | Optional text | STS region. Defaults to `us-east-1` |
| `AVERO_AWS_BROKER_URL` | Text | Fixed HTTPS endpoint for the AWS verification service |
| `AVERO_AWS_BROKER_SIGNING_SECRET` | Secret | Separate random key shared with the AWS verification service for signing requests |

The connection store requires the Supabase URL and server key. A missing binding produces “Avero must configure secure connection storage before AWS setup is available.” A present but invalid key instead fails when the server calls the connection RPC. The server key can bypass RLS and belongs only in a protected runtime secret. Never copy it into `wrangler.jsonc`, Git, build variables, or client code. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

The ARN identifies the role and grants no credentials. The production Worker has no local AWS CLI profile, and the existing STS client has no Worker-specific credential provider. The MVP puts the existing STS verification functions behind a narrow AWS Lambda endpoint using `AveroComplianceRuntime` as its execution role. Lambda receives rotating temporary credentials from AWS. The Worker sends signed, timestamped requests after checking organization administration rights and keeps the generated external ID logic. The endpoint verifies the signature and request age before STS, limits requests to the approved Northstar role ARN, and returns only verified identity or connection metadata. AWS credentials stay in Lambda. Protect the endpoint with request rate limits and avoid logging signing headers or external IDs. The runtime bindings require a deployed verifier endpoint. [Lambda execution roles](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)

Before provisioning the endpoint, review the existing Avero role's trust and permissions. Lambda needs the role to trust `lambda.amazonaws.com`. The role's `sts:AssumeRole` permission must be scoped to the exact approved customer role ARN in account `561616790183`. Get that ARN from Northstar's IAM role setup and obtain approval before any AWS trust or permission changes. Keep the external ID condition in the Northstar trust policy so the existing missing-ID and wrong-ID probes exercise that policy. No new Avero IAM role is needed for this design. If a Northstar customer role has yet to be created, its creation is a separate approved setup step.

After an approved implementation and deployment, open **Integrations** as a Northstar organization owner or admin. The generated policy should name the Avero role and require the organization-specific external ID. Verify the live Avero identity first, then configure the Northstar role from that policy and run **Test connection**. The verifier checks the returned account and role and rejects trust policies that accept a missing or incorrect external ID.

### Provision the AWS verifier after approval

1. Choose the AWS region and the exact Northstar customer role name and path. Record the resulting IAM role ARN in account `561616790183` and the Northstar organization UUID from Supabase. The broker accepts only that pair. You can choose the role name before creating the role. The generated customer trust policy is available after the verifier confirms Avero's identity.
2. In the Avero account, open **IAM → Roles → AveroComplianceRuntime → Trust relationships**. Add this statement to the existing `Statement` array, preserving existing approved entries. If this statement already exists, reuse it.

```json
{
  "Sid": "AllowLambdaExecution",
  "Effect": "Allow",
  "Principal": { "Service": "lambda.amazonaws.com" },
  "Action": "sts:AssumeRole"
}
```

3. In the Lambda region, create an on-demand DynamoDB table named `avero-aws-broker-nonces`. Use a String partition key named `nonce`, no sort key, and enable TTL on the Number attribute `expires_at`. The broker makes a conditional write before STS, so only one invocation can accept a signed nonce across concurrent Lambda instances. If DynamoDB is unavailable, verification fails closed. [DynamoDB conditional writes](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_PutItem.html) · [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)
4. Grant the existing role only the permissions needed by the verifier. Replace the placeholders in the following example. Keep any other permissions required by approved workloads. The connection check uses `GetCallerIdentity`, which requires no IAM grant. If enabling CloudWatch logging, pre-create the function log group and separately grant only `logs:CreateLogStream` and `logs:PutLogEvents` on streams in that group.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ClaimBrokerNonce",
      "Effect": "Allow",
      "Action": "dynamodb:PutItem",
      "Resource": "arn:aws:dynamodb:<REGION>:036600650647:table/avero-aws-broker-nonces"
    },
    {
      "Sid": "AssumeApprovedNorthstarRole",
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "<EXACT_NORTHSTAR_CUSTOMER_ROLE_ARN>"
    }
  ]
}
```

5. Build and package the function. Create a Lambda **Event Function** using Node.js 22, handler `index.handler`, a 20-second timeout, and the existing `AveroComplianceRuntime` execution role. Start with reserved concurrency of 2, subject to the account's available quota. Upload the ZIP, which contains the bundled handler at its root. [Lambda ZIP deployment](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-package.html)

```powershell
npm ci
npm run build:aws-broker
Compress-Archive -LiteralPath dist/aws-broker/index.cjs -DestinationPath dist/aws-broker.zip -Force
```

6. Set the Lambda runtime variables below. Lambda supplies `AWS_REGION` and rotating execution role credentials. Protect access to the function configuration because it contains the signing key.

| Lambda variable | Value |
| --- | --- |
| `AVERO_AWS_BROKER_ORGANIZATION_ID` | Exact Northstar organization UUID from Supabase |
| `AVERO_AWS_BROKER_CUSTOMER_ROLE_ARN` | Exact Northstar customer IAM role ARN in account `561616790183` |
| `AVERO_AWS_BROKER_NONCE_TABLE` | `avero-aws-broker-nonces` |
| `AVERO_AWS_BROKER_SIGNING_SECRET` | 32 random bytes encoded as 64 lowercase hex characters. Use the same value in Cloudflare as a runtime secret |

7. Enable a Lambda Function URL with application-managed authentication (`NONE`) and CORS disabled. The HTTPS endpoint is publicly reachable at the AWS edge, so Lambda's application code authenticates every supported request. It compares an HMAC-SHA-256 signature over the timestamp, nonce, and raw body in constant time, rejects timestamps more than 30 seconds old or 5 seconds ahead, and rejects replayed nonces. A public caller can still invoke the function and consume concurrency. Set an alarm on invocation volume, errors and throttles, and use reserved concurrency to cap simultaneous work. Rotate the shared signing key in Lambda and Cloudflare together. Never log signing headers or request bodies. [Lambda Function URL authentication](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)
8. Generate the signing key locally with the same random-byte command shown below for external IDs, using a separate value. Set the Cloudflare runtime bindings from the table above, using the Lambda Function URL including its trailing slash. Save the credentials through the respective consoles without adding them to shell history or repository files. Deploy the Worker code only after approval and after an unsigned request to the function returns HTTP 401. In Integrations, verify that the generated trust policy appears for the Northstar organization and stays unavailable to other organizations. Apply the generated trust policy to the approved Northstar role, test the connection, then save it. No evidence collection permissions are needed for this connection test.

Local checks use `npm run test:aws-broker` and `node --conditions=react-server --test scripts/test-aws-sts.mjs`. The tests substitute STS and the nonce store. Before enabling production access, verify the actual Lambda execution identity, the DynamoDB conditional write under concurrency, and a Northstar connection against real STS.


### Northstar deployment checklist

The hosted Avero production project contains one exact Northstar Labs match. Use organization UUID `<NORTHSTAR_ORGANIZATION_UUID>` and customer role ARN `arn:aws:iam::561616790183:role/AveroComplianceReadOnly`. The broker validates the Avero identity using only `GetCallerIdentity` after claiming the nonce. The customer role ARN must be configured, but the role can be created and made assumable after Integrations generates its trust policy.

The commands below use PowerShell and `us-east-2`. Run provisioning commands only after approval. Sign in as an authorized Avero AWS administrator before starting.

```powershell
$env:AWS_PAGER = ''
$region = 'us-east-2'
$function = 'avero-aws-broker'
$table = 'avero-aws-broker-nonces'
$runtimeRole = 'arn:aws:iam::036600650647:role/AveroComplianceRuntime'
$customerRole = 'arn:aws:iam::561616790183:role/AveroComplianceReadOnly'
$organization = '<NORTHSTAR_ORGANIZATION_UUID>'
$account = aws sts get-caller-identity --query Account --output text
if ($LASTEXITCODE -or $account -ne '036600650647') { throw 'Sign in to the Avero AWS account first.' }
aws iam get-role --role-name AveroComplianceRuntime
aws iam list-role-policies --role-name AveroComplianceRuntime
aws iam list-attached-role-policies --role-name AveroComplianceRuntime
```

Review every existing inline and attached policy and any permissions boundary. Use `aws iam get-role-policy --role-name AveroComplianceRuntime --policy-name <NAME>` for each inline policy. For attached policies, use `aws iam get-policy --policy-arn <ARN>` and `aws iam get-policy-version --policy-arn <ARN> --version-id <DEFAULT_VERSION>`. Adding a scoped policy does not remove permissions granted by other policies. Review broader grants and existing role consumers before making changes. Use the Lambda service trust statement above and the following execution policy. Save the policy as `dist/aws-broker-execution.json` after creating the local `dist` directory.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:PutItem",
      "Resource": "arn:aws:dynamodb:us-east-2:036600650647:table/avero-aws-broker-nonces"
    },
    {
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "arn:aws:iam::561616790183:role/AveroComplianceReadOnly"
    },
    {
      "Effect": "Allow",
      "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
      "Resource": "arn:aws:logs:us-east-2:036600650647:log-group:/aws/lambda/avero-aws-broker:log-stream:*"
    }
  ]
}
```

After reviewing the existing trust document, add the Lambda trust statement from the previous section and save the merged document as `dist/aws-broker-trust.json`. If the trust is already present, skip the trust update. Pre-create the log group so Lambda does not need `logs:CreateLogGroup`. Run each command only after the previous one succeeds. [Lambda execution roles](https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html)

```powershell
aws iam update-assume-role-policy --role-name AveroComplianceRuntime --policy-document file://dist/aws-broker-trust.json
aws iam put-role-policy --role-name AveroComplianceRuntime --policy-name AveroComplianceBrokerMvp --policy-document file://dist/aws-broker-execution.json
aws dynamodb create-table --region $region --table-name $table --attribute-definitions AttributeName=nonce,AttributeType=S --key-schema AttributeName=nonce,KeyType=HASH --billing-mode PAY_PER_REQUEST
aws dynamodb wait table-exists --region $region --table-name $table
aws dynamodb update-time-to-live --region $region --table-name $table --time-to-live-specification Enabled=true,AttributeName=expires_at
aws dynamodb describe-time-to-live --region $region --table-name $table --query TimeToLiveDescription
aws logs create-log-group --region $region --log-group-name "/aws/lambda/$function"
aws logs put-retention-policy --region $region --log-group-name "/aws/lambda/$function" --retention-in-days 14
npm run build:aws-broker
Compress-Archive -LiteralPath dist/aws-broker/index.cjs -DestinationPath dist/aws-broker.zip -Force
$lambdaEnv = "Variables={AVERO_AWS_BROKER_ORGANIZATION_ID=$organization,AVERO_AWS_BROKER_CUSTOMER_ROLE_ARN=$customerRole,AVERO_AWS_BROKER_NONCE_TABLE=$table}"
aws lambda create-function --region $region --function-name $function --runtime nodejs22.x --handler index.handler --role $runtimeRole --timeout 20 --zip-file fileb://dist/aws-broker.zip --environment $lambdaEnv --query FunctionArn --output text
aws lambda wait function-active-v2 --region $region --function-name $function
aws lambda put-function-concurrency --region $region --function-name $function --reserved-concurrent-executions 2
```

In **Lambda → avero-aws-broker → Configuration → Environment variables**, add `AVERO_AWS_BROKER_SIGNING_SECRET` without replacing the other variables. Generate one 32-byte random value encoded as 64 lowercase hex characters. Save it in a password manager and enter that same value in Cloudflare as a Production runtime Secret. Use a separate value from `AVERO_AWS_EXTERNAL_ID_SECRET`. After the Lambda update succeeds, enable the HTTPS URL. Both resource policy statements below are required for a new `NONE` Function URL created with the CLI. [Function URL authentication](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)

```powershell
aws lambda wait function-updated-v2 --region $region --function-name $function
$brokerUrl = aws lambda create-function-url-config --region $region --function-name $function --auth-type NONE --query FunctionUrl --output text
aws lambda add-permission --region $region --function-name $function --statement-id BrokerFunctionUrl --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE
aws lambda add-permission --region $region --function-name $function --statement-id BrokerInvokeViaUrl --action lambda:InvokeFunction --principal '*' --invoked-via-function-url
curl.exe -sS -o NUL -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{}' $brokerUrl
```

Expect HTTP 401 for the unsigned POST. Set `AVERO_AWS_BROKER_URL` in Cloudflare Production to the returned URL including its trailing slash. Once the Worker code and bindings are deployed, open Integrations as a Northstar owner or admin. A generated trust policy verifies that the Worker and Lambda signing keys match and that Lambda confirmed the Avero runtime identity. Next, create or update the Northstar role with that policy and test and save the connection. Cloudflare masks secret values, so verify equality through a successful signed request. The endpoint is public and unsigned calls can still consume invocation capacity. Keep reserved concurrency and monitor throttles.


### Local configuration

For local development, use an AWS CLI role profile that assumes the Avero runtime role. The source profile can use an existing AWS IAM Identity Center login. The runtime role must trust the approved source identity, and that source identity must have permission to assume the runtime role. Add a profile to the AWS CLI config using the actual role ARN and source profile name. [AWS CLI role profile setup](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-role.html)

```ini
[profile YOUR_RUNTIME_PROFILE]
role_arn = YOUR_AVERO_RUNTIME_IAM_ROLE_ARN
source_profile = YOUR_APPROVED_SOURCE_PROFILE
```

If the source profile uses IAM Identity Center, run `aws sso login --profile YOUR_APPROVED_SOURCE_PROFILE`. Then run `aws sts get-caller-identity --profile YOUR_RUNTIME_PROFILE` and confirm the account and assumed-role name match the Avero runtime role. Set the profile name in the app environment. The production Worker requires the Lambda verifier.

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
