const northstarOrganization = "eb00b10b-d0a2-45e9-a74c-2d09edd57956";

export function isS3PilotEnabled(organization: string) {
  return process.env.AVERO_AWS_S3_SCAN_ENABLED === "true" && organization === northstarOrganization;
}
