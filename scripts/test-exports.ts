import assert from "node:assert/strict";
import { test } from "node:test";
import { csvDocument, exportFilename, policyDocument } from "../src/lib/exports/documents";
import { riskCsvRows, vendorCsvRows } from "../src/lib/exports/checklists";

test("CSV preserves international text, quotes and newlines and protects spreadsheet cells", () => {
  const csv = csvDocument([["Company", "Notes", "Score"],
    ["Café & Co.", 'A "quoted" note,\nwith two lines', 6],
    ["=HYPERLINK()", "  @SUM(1)", null]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.endsWith("\r\n"));
  assert.ok(csv.includes('"Café & Co."'));
  assert.ok(csv.includes('"A ""quoted"" note,\nwith two lines"'));
  assert.ok(csv.includes("\"'=HYPERLINK()\""));
  assert.ok(csv.includes("\"'  @SUM(1)\""));
});

test("risk CSV includes context, level and saved scores while retaining unreviewed items", () => {
  const rows = riskCsvRows("Fixture company", {
    id: "fixture-run", title: "AWS risk review", updated_at: "2026-11-17T00:00:00Z",
    items: [
      { question: "Access", review: { likelihood: 2, impact: 3, mitigation: "Review roles", owner: "CISO", dueDate: "2026-12-01", status: "in_progress" } },
      { question: "Backups", review: null, noRisk: true },
      { question: "Logs", review: null },
    ],
  });
  assert.equal(rows[0].length, 14);
  assert.ok(rows.every((row) => row.length === rows[0].length));
  assert.equal(rows[1][0], "Fixture company");
  assert.deepEqual(rows[1].slice(6, 10), [2, 3, 6, "High"]);
  assert.equal(rows[1][13], "In progress");
  assert.equal(rows[2][5], "No risk identified");
  assert.equal(rows[2][8], null);
  assert.equal(rows[3][5], "Unreviewed");
});

test("vendor CSV includes company, service, dates and evidence filenames without private links", () => {
  const rows = vendorCsvRows("Fixture company", { name: "Vendor", service: "Hosting" }, [{
    id: "fixture", label: "SOC 2 report", kind: "document", required: true, details: "Review notes",
    file_name: "report.pdf", due_on: "2026-10-01", expires_on: "2026-11-01",
  }], "2026-11-17", "2026-12-17");
  assert.equal(rows[1].length, rows[0].length);
  assert.equal(rows[1][6], "Expired");
  assert.equal(rows[1][10], "report.pdf");
  assert.doesNotMatch(csvDocument(rows), /signedUrl|storage_path|token=/);
});

test("policy HTML identifies draft status, company and version and safely escapes custom text", () => {
  const html = policyDocument({
    title: '<script>alert("test")</script>', body: '1. Requirements\n\nKeep <customer> data safe.\nOwner: Café & Co.',
    version: 2, status: "draft", updated_at: "2026-11-17T00:00:00Z",
  }, "Fixture & Co.");
  assert.doesNotMatch(html, /<script>/);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("Fixture &amp; Co."));
  assert.ok(html.includes("Draft — pending approval"));
  assert.ok(html.includes("Last saved 2026-11-17 UTC"));
  assert.ok(html.includes("<h2>1. Requirements</h2>"));
  assert.ok(html.includes("@media print"));
  assert.ok(html.includes("@page{size:A4"));
  assert.equal(exportFilename(["Café / Co.", "Policy: Access", "v2", "draft"], "html"), "cafe-co-policy-access-v2-draft.html");
});
