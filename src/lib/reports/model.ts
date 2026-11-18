import type { AutomatedScan } from "@/lib/assessments/types";
import type { ChecklistItem } from "@/lib/risks/checklist";
import type { VendorItem } from "@/lib/vendors/checklist";

export type ReadinessReport = {
  company: string;
  generatedAt: string;
  scan: AutomatedScan | null;
  policies: { id: string; title: string; version: number; status: string; updated_at: string }[];
  risks: { id: string; template_id: string; title: string; items: ChecklistItem[]; updated_at: string }[];
  vendors: { id: string; name: string; service: string | null }[];
  vendorItems: (VendorItem & { vendor_id: string })[];
};
