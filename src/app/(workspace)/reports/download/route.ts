import { requireWorkspace } from "@/lib/workspace";
import { loadReadinessReport } from "@/lib/reports/server";
import { readinessDocument } from "@/lib/reports/document";
import { exportFilename } from "@/lib/exports/documents";

export const dynamic = "force-dynamic";

export async function GET() {
  const { client, organization } = await requireWorkspace();
  try {
    const report = await loadReadinessReport(client, organization);
    const filename = exportFilename([organization.name, "soc2-readiness-report", report.generatedAt.slice(0, 10)], "html");
    return new Response(readinessDocument(report), { headers: {
      "Content-Type": "text/html;charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    } });
  } catch {
    return new Response("The readiness report could not be generated completely. Return to Reports and try again. If this persists, contact support.", {
      status: 503, headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
}
