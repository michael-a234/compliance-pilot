import assert from "node:assert/strict";
import { test } from "node:test";
import { isS3PilotEnabled } from "../src/lib/aws/s3-pilot.ts";

test("S3 scanning requires the explicit flag and the Northstar organization", () => {
  const northstar = "eb00b10b-d0a2-45e9-a74c-2d09edd57956";
  const other = "6388ee65-b769-43cf-8514-7e95675fb787";
  const previous = process.env.AVERO_AWS_S3_SCAN_ENABLED;
  try {
    delete process.env.AVERO_AWS_S3_SCAN_ENABLED;
    assert.equal(isS3PilotEnabled(northstar), false);
    process.env.AVERO_AWS_S3_SCAN_ENABLED = "false";
    assert.equal(isS3PilotEnabled(northstar), false);
    process.env.AVERO_AWS_S3_SCAN_ENABLED = "true";
    assert.equal(isS3PilotEnabled(northstar), true);
    assert.equal(isS3PilotEnabled(other), false);
  } finally {
    if (previous === undefined) delete process.env.AVERO_AWS_S3_SCAN_ENABLED;
    else process.env.AVERO_AWS_S3_SCAN_ENABLED = previous;
  }
});
