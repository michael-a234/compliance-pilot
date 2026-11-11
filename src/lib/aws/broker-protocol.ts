import { createHmac, timingSafeEqual } from "node:crypto";

export const runtimeRoleArn = "arn:aws:iam::036600650647:role/AveroComplianceRuntime";
export const customerAccountId = "561616790183";
export const brokerSigningKeyPattern = /^[0-9a-f]{64}$/;
export const noncePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const maxBrokerBodyBytes = 4096;

export function brokerSignature(key: string, timestamp: string, nonce: string, body: string) {
  return createHmac("sha256", Buffer.from(key, "hex"))
    .update(`avero-sts-v1\n${timestamp}\n${nonce}\n${body}`).digest("hex");
}

export function validBrokerSignature(key: string, timestamp: string, nonce: string, body: string, signature: string) {
  return brokerSigningKeyPattern.test(signature) &&
    timingSafeEqual(Buffer.from(brokerSignature(key, timestamp, nonce, body), "hex"), Buffer.from(signature, "hex"));
}
