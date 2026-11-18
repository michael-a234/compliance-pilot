import { riskScore, type ChecklistItem } from "@/lib/risks/checklist";
import { vendorItemStatus, type VendorItem } from "@/lib/vendors/checklist";
import { displayStatus } from "./documents";

export function riskCsvRows(company: string, run: {
  id: string; title: string; updated_at: string; items: ChecklistItem[];
}) {
  return [
    ["Company", "Assessment", "Assessment ID", "Last saved (UTC)", "Question", "Review result",
      "Likelihood (1–3)", "Impact (1–3)", "Risk score (1–9)", "Risk level", "Mitigation", "Owner", "Due date", "Mitigation status"],
    ...run.items.map(({ question, review, noRisk }) => {
      const score = !noRisk && review ? riskScore(review.likelihood, review.impact) : null;
      return [
        company, run.title, run.id, new Date(run.updated_at).toISOString(), question,
        noRisk ? "No risk identified" : review ? "Risk identified" : "Unreviewed",
        noRisk ? null : review?.likelihood ?? null, noRisk ? null : review?.impact ?? null,
        score?.score ?? null, score?.level ?? null, noRisk ? null : review?.mitigation ?? null,
        noRisk ? null : review?.owner ?? null, noRisk ? null : review?.dueDate ?? null,
        !noRisk && review ? displayStatus(review.status) : null,
      ];
    }),
  ];
}

export function vendorCsvRows(company: string, vendor: {
  name: string; service: string | null;
}, items: VendorItem[], today: string, soon: string) {
  return [
    ["Company", "Vendor", "Service", "Status as of (UTC)", "Checklist item", "Item type", "Status",
      "Required", "Due date", "Expiry or next review date", "Evidence filename", "Notes or information"],
    ...items.map((item) => [
      company, vendor.name, vendor.service, today, item.label, displayStatus(item.kind),
      vendorItemStatus(item, today, soon), item.required ? "Yes" : "No",
      item.due_on, item.expires_on, item.file_name, item.details,
    ]),
  ];
}
