export const company = {
  name: "Northstar Labs",
  industry: "B2B software",
  size: "26–50 employees",
  scope: "Production SaaS platform and supporting cloud infrastructure",
  owner: "Maya Chen · Head of Engineering",
};

export const progress = [
  { month: "May", score: 36 }, { month: "Jun", score: 43 },
  { month: "Jul", score: 42 }, { month: "Aug", score: 58 },
  { month: "Sep", score: 63 }, { month: "Oct", score: 75 },
];

export const controls = [
  { criterion: "CC1.1", title: "Code of conduct and accountability", assessed: 3, implemented: 3 },
  { criterion: "CC2.2", title: "Internal security communications", assessed: 3, implemented: 3 },
  { criterion: "CC3.2", title: "Risk identification and analysis", assessed: 3, implemented: 2 },
  { criterion: "CC4.1", title: "Control monitoring", assessed: 3, implemented: 2 },
  { criterion: "CC6.1", title: "Logical access and authentication", assessed: 4, implemented: 3 },
  { criterion: "CC6.2", title: "Account provisioning and removal", assessed: 3, implemented: 2 },
  { criterion: "CC7.2", title: "Security event monitoring", assessed: 2, implemented: 1 },
  { criterion: "CC8.1", title: "Production change management", assessed: 3, implemented: 2 },
];

export const risks = [
  { name: "Stale contractor access", impact: "High", owner: "IT Operations", status: "Open" },
  { name: "Vendor recovery plans lack evidence", impact: "Medium", owner: "Security", status: "In progress" },
  { name: "Incomplete production alert coverage", impact: "Medium", owner: "Platform", status: "Open" },
];

export const tasks = [
  "Reconcile contractor accounts", "Capture vendor recovery evidence",
  "Expand production alert coverage", "Publish access review cadence",
  "Document emergency change approvals",
];

export const activity = [
  { title: "Access provisioning assessed", detail: "CC6.2 · Logical access", date: "Oct 28", tone: "green" },
  { title: "Monitoring gap identified", detail: "CC7.2 · System operations", date: "Oct 25", tone: "amber" },
  { title: "Change approvals reviewed", detail: "CC8.1 · Change management", date: "Oct 22", tone: "blue" },
];

export const evidence = [
  { title: "Q4 access review.xlsx", detail: "Access management", date: "Oct 28", tone: "green" },
  { title: "Incident response plan.pdf", detail: "Incident response", date: "Oct 24", tone: "blue" },
  { title: "Production change log.csv", detail: "Change management", date: "Oct 22", tone: "blue" },
];

export const policies = [
  ["Access Control Policy", "Security", "Approved"],
  ["Incident Response Plan", "Platform", "Approved"],
  ["Vendor Risk Management Policy", "Operations", "Draft"],
];

export const vendors = [
  ["Amazon Web Services", "Cloud hosting", "Critical", "Reviewed"],
  ["GitHub", "Source control", "High", "Reviewed"],
  ["Slack", "Communications", "Medium", "Review due"],
];
