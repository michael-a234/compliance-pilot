import { LayoutDashboard, Building2, Plug, ClipboardCheck, FileText, ShieldAlert, Users, ChartNoAxesCombined, Settings } from "lucide-react";

export const navigation = [
  { slug: "", label: "Overview", icon: LayoutDashboard },
  { slug: "company-profile", label: "Company Profile", icon: Building2 },
  { slug: "integrations", label: "Integrations", icon: Plug },
  { slug: "assessments", label: "Assessments", icon: ClipboardCheck },
  { slug: "policies", label: "Policies", icon: FileText },
  { slug: "risk-assessments", label: "Risk Assessments", icon: ShieldAlert },
  { slug: "vendors", label: "Vendor Tracker", icon: Users },
  { slug: "reports", label: "Reports", icon: ChartNoAxesCombined },
  { slug: "settings", label: "Settings & Billing", icon: Settings },
];
