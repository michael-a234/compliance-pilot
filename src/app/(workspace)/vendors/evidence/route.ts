import { randomUUID } from "node:crypto";
import { requireWorkspace } from "@/lib/workspace";
import { maxVendorEvidenceBytes, vendorEvidenceTypes, vendorUuid } from "@/lib/vendors/checklist";

const bucket = "compliance-evidence";
const error = (message: string, status: number) => Response.json({ message }, { status });

export async function GET(request: Request) {
  const { client, organization } = await requireWorkspace();
  const id = new URL(request.url).searchParams.get("item") ?? "";
  if (!vendorUuid.test(id)) return error("Evidence unavailable.", 404);
  const result = await client.from("vendor_checklist_items").select("storage_path,file_name")
    .eq("organization_id", organization.id).eq("id", id).maybeSingle();
  if (!result.data?.storage_path) return error("Evidence unavailable.", 404);
  const signed = await client.storage.from(bucket).createSignedUrl(result.data.storage_path, 30, {
    download: result.data.file_name,
  });
  if (!signed.data) return error("Evidence unavailable.", 404);
  return new Response(null, { status: 303, headers: { Location: signed.data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const appUrl = process.env.APP_URL ?? request.url;
  if (!URL.canParse(appUrl) || origin !== new URL(appUrl).origin) return error("Invalid upload origin.", 403);
  const { client, organization, role } = await requireWorkspace();
  if (!["owner", "admin", "member"].includes(role)) return error("You have read-only access.", 403);
  const id = new URL(request.url).searchParams.get("item") ?? "";
  if (!vendorUuid.test(id)) return error("Checklist item unavailable.", 404);
  const item = await client.from("vendor_checklist_items").select("vendor_id,storage_path")
    .eq("organization_id", organization.id).eq("id", id).eq("kind", "document").maybeSingle();
  if (!item.data) return error("Checklist item unavailable.", 404);
  const type = vendorEvidenceTypes.find((candidate) => candidate === request.headers.get("content-type"));
  let fileName: string;
  try {
    fileName = decodeURIComponent(request.headers.get("x-evidence-name") ?? "")
      .replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(0, 180);
  } catch {
    return error("Invalid filename.", 400);
  }
  if (!request.body || !type || !fileName) return error("Choose a PDF, PNG, JPEG, or text file.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxVendorEvidenceBytes) {
        await reader.cancel();
        return error("Use a file up to 10 MB.", 413);
      }
      chunks.push(new Uint8Array(value));
    }
  } catch {
    return error("The upload was interrupted.", 400);
  } finally {
    reader.releaseLock();
  }
  if (!length) return error("Choose a file with content.", 400);
  const path = `${organization.id}/vendors/${item.data.vendor_id}/${id}/${randomUUID()}`;
  const storage = client.storage.from(bucket);
  const uploaded = await storage.upload(path, new Blob(chunks, { type }));
  if (uploaded.error) return error("Could not upload evidence.", 502);
  const update = client.from("vendor_checklist_items").update({ storage_path: path, file_name: fileName })
    .eq("organization_id", organization.id).eq("id", id);
  const previous = item.data.storage_path;
  const saved = await (previous ? update.eq("storage_path", previous) : update.is("storage_path", null)).select("id").maybeSingle();
  if (saved.error || !saved.data) {
    await storage.remove([path]);
    return error("Could not attach evidence. Refresh and try again.", 409);
  }
  if (previous) await storage.remove([previous]);
  return Response.json({ message: "Evidence saved." });
}
