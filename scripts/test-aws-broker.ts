import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { GetCallerIdentityCommand } from "@aws-sdk/client-sts";
import { collectS3Evidence } from "../aws/s3-collector";
import { evaluateS3Evidence, isExpectedS3Evidence, protectionFlags, s3Operation } from "../src/lib/aws/s3-evidence";
import { createBroker, handler } from "../aws/broker";
import { verifyOrganizationAwsConnection, verifyRuntimeForOrganization } from "../src/lib/aws/broker-client";
import { brokerSignature, runtimeRoleArn } from "../src/lib/aws/broker-protocol";
import { organizationExternalId, parseRoleArn, verifyAveroPrincipal } from "../src/lib/aws/sts";

const organization = "00000000-0000-4000-8000-000000000001";
const foreignOrganization = "00000000-0000-4000-8000-000000000002";
const roleArn = "arn:aws:iam::561616790183:role/FixtureOnly";
const signingKey = "ab".repeat(32);
const identity = { operation: "identity", organization };
const config = { principal: parseRoleArn(runtimeRoleArn)!, region: "us-east-1", externalIdSecret: "fixture-only-external-id-secret-value" };
const externalId = organizationExternalId(config, organization);
const connection = { operation: "connection", organization, roleArn, externalId };
const scanId = "00000000-0000-4000-8000-000000000003";
const scanRequest = { ...connection, operation: s3Operation, scanId };
const scope = { organizationId: organization, scanId, awsAccountId: "561616790183", roleArn };
const enabled = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true };
const awsError = (name: string) => Object.assign(new Error("private upstream detail"), { name });

function fixture() {
  const used = new Set<string>();
  const calls: string[] = [];
  const broker = createBroker({ signingKey, organization, roleArn, region: "us-east-1" }, {
    async claimNonce(nonce, expiresAt) {
      assert.ok(expiresAt > Date.now() / 1000 + 60);
      if (used.has(nonce)) return false;
      used.add(nonce);
      return true;
    },
    async verifyIdentity(runtime) {
      assert.equal(runtime.principal.arn, runtimeRoleArn);
      calls.push("identity");
    },
    async collectS3(_runtime, role, id, org, scan) {
      assert.deepEqual([role, id, org, scan], [roleArn, externalId, organization, scanId]);
      calls.push("s3");
      return collectS3Evidence(scope, { list: async () => ({}), account: async () => enabled,
        bucket: async () => { throw new Error("empty inventory"); } }, new AbortController().signal);
    },
    async verifyConnection(runtime, role, id) {
      assert.equal(runtime.principal.arn, runtimeRoleArn);
      assert.equal(role, roleArn);
      assert.equal(id, externalId);
      calls.push("connection");
      return { accountId: "561616790183", roleArn, credentials: "must never be returned" };
    },
  });
  return { broker, calls, used };
}

function request(payload: object, skew = 0) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) + skew);
  const nonce = randomUUID();
  return { rawPath: "/", requestContext: { http: { method: "POST" } }, body, headers: {
    "x-avero-timestamp": timestamp, "x-avero-nonce": nonce,
    "x-avero-signature": brokerSignature(signingKey, timestamp, nonce, body),
  } };
}

test("Lambda rejects unsigned requests before initialization and logs only a fixed code on invalid configuration", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  const log = t.mock.method(console, "error", () => {});
  const signed = request(identity);
  const unsigned = { ...signed, headers: {} };
  const context = { awsRequestId: "fixture-request" };
  delete process.env.AVERO_AWS_BROKER_NONCE_TABLE;
  assert.equal((await handler(unsigned, context)).statusCode, 401);
  assert.equal(log.mock.callCount(), 0);
  assert.equal((await handler(signed, context)).statusCode, 503);
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]), {
    event: "aws_broker_unavailable", stage: "invalid_configuration", requestId: "fixture-request",
  });
  Object.assign(process.env, {
    AWS_REGION: "us-east-2",
    AVERO_AWS_BROKER_NONCE_TABLE: "fixture-nonces",
    AVERO_AWS_BROKER_SIGNING_SECRET: signingKey,
    AVERO_AWS_BROKER_ORGANIZATION_ID: organization,
    AVERO_AWS_BROKER_CUSTOMER_ROLE_ARN: roleArn,
  });
  assert.equal((await handler(unsigned, context)).statusCode, 401);
  assert.equal(log.mock.callCount(), 1);
});

test("rejects unsigned, tampered, stale and future requests before claiming a nonce or calling STS", async () => {
  const { broker, calls, used } = fixture();
  const unsigned = { ...request(identity), headers: {} };
  const valid = request(identity);
  const invalid = { ...valid, headers: { ...valid.headers, "x-avero-signature": "ff".repeat(32) } };
  for (const event of [unsigned, invalid, { ...valid, body: JSON.stringify(connection) }, request(identity, -31), request(identity, 10)]) {
    assert.equal((await broker(event)).statusCode, 401);
  }
  assert.equal((await broker({ ...valid, rawPath: "/other" })).statusCode, 405);
  assert.deepEqual(calls, []);
  assert.equal(used.size, 0);
});

test("only one of two concurrent replay attempts reaches STS and responses omit credentials", async () => {
  const { broker, calls } = fixture();
  const event = request(connection);
  const results = await Promise.all([broker(event), broker(event)]);
  assert.deepEqual(results.map(({ statusCode }) => statusCode).sort(), [200, 409]);
  assert.deepEqual(calls, ["connection"]);
  assert.deepEqual(JSON.parse(results.find(({ statusCode }) => statusCode === 200)!.body),
    { status: "verified", accountId: "561616790183", roleArn });
});

test("rejects valid signatures for a different organization, role or operation", async () => {
  const { broker, calls, used } = fixture();
  assert.equal((await broker(request({ ...identity, organization: foreignOrganization }))).statusCode, 403);
  assert.equal((await broker(request({ ...connection, organization: foreignOrganization }))).statusCode, 403);
  assert.equal((await broker(request({ ...connection, roleArn: roleArn + "Other" }))).statusCode, 403);
  assert.equal((await broker(request({ ...identity, operation: "scan" }))).statusCode, 400);
  assert.equal((await broker(request({ ...connection, externalId: "invalid" }))).statusCode, 400);
  assert.deepEqual(calls, []);
  assert.equal(used.size, 0);
});

test("fails closed when the durable nonce store is unavailable", async () => {
  const never = async () => { throw new Error("must not call STS"); };
  const broker = createBroker({ signingKey, organization, roleArn, region: "us-east-1" }, {
    claimNonce: never, verifyIdentity: never, verifyConnection: never, collectS3: never,
  });
  const response = await broker(request(identity));
  assert.equal(response.statusCode, 503);
  assert.equal(response.body, '{"status":"unavailable"}');
});

test("verifies the Avero runtime before the Northstar role is assumable", async () => {
  let identityCalls = 0;
  const broker = createBroker({ signingKey, organization, roleArn, region: "us-east-1" }, {
    claimNonce: async () => true,
    verifyIdentity: (runtime) => verifyAveroPrincipal(runtime, () => ({
      async send(command) {
        assert.ok(command instanceof GetCallerIdentityCommand);
        identityCalls++;
        return { Account: "036600650647", Arn: "arn:aws:sts::036600650647:assumed-role/AveroComplianceRuntime/fixture" };
      },
      destroy() {},
    })),
    verifyConnection: async () => { throw new Error("Customer role is unavailable"); },
    collectS3: async () => { throw new Error("Unexpected collection"); },
  });
  const response = await broker(request(identity));
  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { status: "verified", accountId: "036600650647", roleArn: runtimeRoleArn });
  assert.equal(identityCalls, 1);
});

test("production Worker signs requests and accepts only the expected verified identity", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.AVERO_AWS_BROKER_URL;
  delete process.env.AVERO_AWS_BROKER_SIGNING_SECRET;
  await assert.rejects(verifyRuntimeForOrganization(config, organization), /configure its AWS verification service/);
  process.env.AVERO_AWS_BROKER_URL = "https://fixture.lambda-url.us-east-1.on.aws/";
  process.env.AVERO_AWS_BROKER_SIGNING_SECRET = signingKey;
  const { broker, calls } = fixture();
  t.mock.method(globalThis, "fetch", async (url: string, init: {
    redirect: string; method: string; headers: Record<string, string>; body: string;
  }) => {
    assert.equal(url, process.env.AVERO_AWS_BROKER_URL);
    assert.equal(init.redirect, "manual");
    const result = await broker({ rawPath: "/", requestContext: { http: { method: init.method } },
      headers: init.headers, body: init.body });
    return new Response(result.body, { status: result.statusCode });
  });
  await verifyRuntimeForOrganization(config, organization);
  assert.deepEqual(await verifyOrganizationAwsConnection(config, organization, roleArn, externalId),
    { accountId: "561616790183", roleArn });
  await assert.rejects(verifyRuntimeForOrganization(config, foreignOrganization), /unavailable for this organization/);
  await assert.rejects(verifyOrganizationAwsConnection(config, foreignOrganization, roleArn, externalId), /unavailable for this organization/);
  assert.deepEqual(calls, ["identity", "connection"]);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => Response.json({ status: "verified", accountId: "000000000000", roleArn }));
  await assert.rejects(verifyOrganizationAwsConnection(config, organization, roleArn, externalId), /did not confirm/);
  t.mock.restoreAll();
  const redirected = t.mock.method(globalThis, "fetch", async () => Response.redirect("https://example.test/"));
  await assert.rejects(verifyRuntimeForOrganization(config, organization), /unexpected redirect/);
  assert.equal(redirected.mock.callCount(), 1);
});

test("authorizes and validates the signed S3 operation before collection", async () => {
  const { broker, calls } = fixture();
  const signed = request(scanRequest);
  assert.equal((await broker({ ...signed, body: signed.body + " " })).statusCode, 401);
  assert.equal((await broker(request(scanRequest, -31))).statusCode, 401);
  assert.equal((await broker(request({ ...scanRequest, organization: foreignOrganization }))).statusCode, 403);
  assert.equal((await broker(request({ ...scanRequest, roleArn: roleArn + "Other" }))).statusCode, 403);
  assert.equal((await broker(request({ ...scanRequest, scanId: "bad" }))).statusCode, 400);
  const result = await broker(signed);
  assert.equal(result.statusCode, 200);
  assert.equal((await broker(signed)).statusCode, 409);
  assert.deepEqual(calls, ["s3"]);
  const evidence = JSON.parse(result.body);
  const expected = { scanId, organizationId: organization, roleArn, accountId: scope.awsAccountId };
  assert.ok(isExpectedS3Evidence(evidence, expected));
  assert.equal(isExpectedS3Evidence({ ...evidence, awsAccountId: "000000000000" }, expected), false);
  assert.equal(isExpectedS3Evidence({ ...evidence, organizationId: foreignOrganization }, expected), false);
  assert.equal(isExpectedS3Evidence({ ...evidence, credentials: "forbidden" }, expected), false);
  assert.equal(evaluateS3Evidence(evidence).status, "passed");
  assert.equal(evidence.buckets.length, 0);
});

test("paginates, uses the listed regions and preserves missing and denied observations", async () => {
  const tokens: (string | undefined)[] = [];
  const regions: string[] = [];
  const evidence = await collectS3Evidence(scope, {
    async list(token) {
      tokens.push(token);
      return token ? { Buckets: [{ Name: "fixture-two", BucketRegion: "us-east-2" }] }
        : { ContinuationToken: "next", Buckets: [{ Name: "fixture-one", BucketRegion: "us-west-2" }] };
    },
    async account() { throw awsError("NoSuchPublicAccessBlockConfiguration"); },
    async bucket(name, region) {
      regions.push(region);
      throw awsError(name === "fixture-one" ? "NoSuchPublicAccessBlockConfiguration" : "AccessDenied");
    },
  }, new AbortController().signal);
  assert.deepEqual(tokens, [undefined, "next"]);
  assert.deepEqual(regions.sort(), ["us-east-2", "us-west-2"]);
  const result = evaluateS3Evidence(evidence);
  assert.equal(result.status, "failed");
  assert.equal(result.evaluation.account, "gap");
  assert.deepEqual(result.evaluation.buckets.map(({ result }) => result), ["gap", "unknown"]);
  assert.equal(result.evaluation.incomplete, true);
  assert.doesNotMatch(JSON.stringify(result), /private upstream detail|ContinuationToken/);
});

test("each of the four flags is independently evaluated at each scope", async () => {
  for (const flag of protectionFlags) {
    for (const accountGap of [true, false]) {
      const evidence = await collectS3Evidence(scope, {
        list: async () => ({ Buckets: [{ Name: "fixture-one", BucketRegion: "us-east-2" }] }),
        account: async () => ({ ...enabled, [flag]: !accountGap }),
        bucket: async () => ({ ...enabled, [flag]: accountGap }),
      }, new AbortController().signal);
      const result = evaluateS3Evidence(evidence);
      assert.equal(result.status, "failed");
      assert.equal(result.evaluation.account, accountGap ? "gap" : "protected");
      assert.equal(result.evaluation.buckets[0].result, accountGap ? "protected" : "gap");
    }
  }
});

test("partial inventory, exhausted throttling, timeouts, and unknown flags never pass", async () => {
  let calls = 0;
  const deadline = new AbortController();
  const evidence = await collectS3Evidence(scope, {
    async list(token) {
      calls++;
      if (token) throw awsError("SlowDown");
      return { ContinuationToken: "next", Buckets: [{ Name: "fixture-one", BucketRegion: "us-east-2" }] };
    },
    account: async () => enabled,
    bucket: async () => enabled,
  }, deadline.signal);
  assert.equal(calls, 3);
  assert.equal(evidence.inventory.state, "partial");
  assert.equal(evidence.inventory.reason, "throttled");
  assert.equal(evaluateS3Evidence(evidence).status, "unable_to_verify");
  const repeat = await collectS3Evidence(scope, {
    list: async () => ({ ContinuationToken: "same" }),
    account: async () => ({}), bucket: async () => enabled,
  }, deadline.signal);
  assert.equal(repeat.inventory.reason, "pagination_error");
  assert.equal(evaluateS3Evidence(repeat).status, "unable_to_verify");
  deadline.abort(new DOMException("private timeout", "TimeoutError"));
  const expired = await collectS3Evidence(scope, { list: async () => ({}), account: async () => enabled,
    bucket: async () => enabled }, deadline.signal);
  assert.equal(expired.inventory.reason, "timeout");
  assert.equal(evaluateS3Evidence(expired).status, "unable_to_verify");
});
