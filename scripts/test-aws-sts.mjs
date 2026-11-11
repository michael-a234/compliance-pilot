import assert from "node:assert/strict";
import test from "node:test";
import { AssumeRoleCommand, GetCallerIdentityCommand } from "@aws-sdk/client-sts";
import { assumeS3EvidenceSession, organizationExternalId, parseRoleArn, verifyAwsConnection, verifyAveroPrincipal } from "../src/lib/aws/sts.ts";

const principal = parseRoleArn("arn:aws:iam::111111111111:role/runtime/AveroRuntime");
const role = "arn:aws:iam::222222222222:role/security/AveroEvidence";
const config = { principal, region: "us-east-1", externalIdSecret: "fixture-only-external-id-secret-value" };
const externalId = organizationExternalId(config, "fixture-organization");

function awsError(name) {
  return Object.assign(new Error("AWS error details must stay server-side"), { name });
}

function mockAws({ sourceError, assumeError, wrongAccount, weakTrust, expired } = {}) {
  const calls = [];
  let sessionArn;
  let destroyed = 0;
  const factory = (options) => ({
    async send(command) {
      calls.push(command);
      if (command instanceof GetCallerIdentityCommand) {
        if (options.credentials) {
          return { Account: wrongAccount ? "333333333333" : "222222222222", Arn: sessionArn };
        }
        if (sourceError) throw sourceError;
        return { Account: principal.account, Arn: "arn:aws:sts::111111111111:assumed-role/AveroRuntime/fixture" };
      }
      assert.ok(command instanceof AssumeRoleCommand);
      if (assumeError) throw assumeError;
      if (command.input.ExternalId !== externalId && !weakTrust?.(command.input.ExternalId)) throw awsError("AccessDenied");
      sessionArn = "arn:aws:sts::222222222222:assumed-role/AveroEvidence/" + command.input.RoleSessionName;
      return {
        AssumedRoleUser: { Arn: sessionArn },
        Credentials: {
          AccessKeyId: "mock-access-key", SecretAccessKey: "mock-secret", SessionToken: "mock-session",
          Expiration: new Date(Date.now() + (expired ? -1000 : 60000)),
        },
      };
    },
    destroy() { destroyed++; },
  });
  return { calls, factory, destroyed: () => destroyed };
}

test("validates role ARN and organization-specific external IDs", () => {
  assert.equal(parseRoleArn(role)?.account, "222222222222");
  for (const value of ["https://example.com", "arn:aws:iam::222222222222:root",
    "arn:aws:iam::222222222222:user/example", "arn:aws-cn:iam::222222222222:role/example", role + "\nother"]) {
    assert.equal(parseRoleArn(value), null);
  }
  assert.match(externalId, /^[a-f0-9]{64}$/);
  assert.equal(externalId, organizationExternalId(config, "fixture-organization"));
  assert.notEqual(externalId, organizationExternalId(config, "different-organization"));
});

test("mock STS verifies temporary session identity and returns metadata only", async () => {
  const mock = mockAws();
  const result = await verifyAwsConnection(config, role, externalId, mock.factory);
  assert.deepEqual(result, { accountId: "222222222222", roleArn: role });
  const assumptions = mock.calls.filter((call) => call instanceof AssumeRoleCommand);
  assert.equal(assumptions.length, 3);
  assert.equal(assumptions[0].input.ExternalId, externalId);
  assert.equal(assumptions[1].input.ExternalId, undefined);
  assert.notEqual(assumptions[2].input.ExternalId, externalId);
  assert.ok(assumptions.every(({ input }) => input.RoleArn === role && input.DurationSeconds === 900
    && JSON.parse(input.Policy).Statement[0].Effect === "Deny"));
  assert.equal(mock.destroyed(), 2);
});

test("rejects a role that accepts a missing or incorrect external ID", async () => {
  for (const weakTrust of [(id) => id === undefined, (id) => id !== undefined]) {
    await assert.rejects(verifyAwsConnection(config, role, externalId, mockAws({ weakTrust }).factory), /must reject requests/);
  }
});

test("rejects wrong account, same account, and expired assumed credentials", async () => {
  await assert.rejects(verifyAwsConnection(config, role, externalId, mockAws({ wrongAccount: true }).factory), /does not match/);
  await assert.rejects(verifyAwsConnection(config, principal.arn, externalId, mockAws().factory), /different AWS account/);
  await assert.rejects(verifyAwsConnection(config, role, externalId, mockAws({ expired: true }).factory), /usable temporary session/);
});

test("rejects a mismatched runtime principal before assuming any customer role", async () => {
  const mock = mockAws();
  const wrong = { ...config, principal: parseRoleArn("arn:aws:iam::111111111111:role/WrongRuntime") };
  await assert.rejects(verifyAwsConnection(wrong, role, externalId, mock.factory), /runtime identity does not match/);
  assert.equal(mock.calls.length, 1);
  await verifyAveroPrincipal(config, mockAws().factory);
});

test("reports permission and credential failures without forwarding AWS details", async () => {
  await assert.rejects(verifyAwsConnection(config, role, externalId, mockAws({ assumeError: awsError("AccessDenied") }).factory), /AWS denied access/);
  for (const name of ["ExpiredToken", "InvalidClientTokenId", "CredentialsProviderError"]) {
    await assert.rejects(verifyAwsConnection(config, role, externalId, mockAws({ sourceError: awsError(name) }).factory), /session is unavailable or expired/);
  }
});

test("times out a stalled credential or STS call", async () => {
  let destroyed = false;
  const factory = () => ({ send: () => new Promise(() => {}), destroy() { destroyed = true; } });
  await assert.rejects(verifyAwsConnection(config, role, externalId, factory, 10), /timed out/);
  assert.ok(destroyed);
});
test("S3 session checks assumed identity and limits its permissions to protection reads", async () => {
  const mock = mockAws();
  const session = await assumeS3EvidenceSession(config, role, externalId, mock.factory);
  assert.equal(session.accountId, "222222222222");
  const assumptions = mock.calls.filter((call) => call instanceof AssumeRoleCommand);
  const policy = JSON.parse(assumptions[0].input.Policy);
  assert.deepEqual(policy.Statement.flatMap(({ Action }) => Action).sort(),
    ["s3:GetAccountPublicAccessBlock", "s3:GetBucketPublicAccessBlock", "s3:ListAllMyBuckets"]);
  assert.ok(assumptions.slice(1).every(({ input }) => JSON.parse(input.Policy).Statement[0].Effect === "Deny"));
  await assert.rejects(assumeS3EvidenceSession(config, role, externalId, mockAws({ wrongAccount: true }).factory), /does not match/);
  await assert.rejects(assumeS3EvidenceSession(config, role, externalId, mockAws({ assumeError: awsError("AccessDenied") }).factory), /AWS denied access/);
});
