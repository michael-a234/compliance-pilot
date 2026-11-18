type CsvCell = string | number | null;

export function csvDocument(rows: CsvCell[][]) {
  const csv = rows.map((row) => row.map((value) => {
    const text = String(value ?? "").replaceAll("\u0000", "");
    const safe = typeof value === "string" && /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  return "\uFEFF" + csv + "\r\n";
}

export function exportFilename(parts: (string | number)[], extension: "csv" | "html") {
  const stem = parts.map((part) => String(part).normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70))
    .filter(Boolean).join("-") || "compliance-pilot-export";
  return stem + "." + extension;
}

export function displayStatus(status: string) {
  return status.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

function htmlText(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function policyDocument(policy: {
  title: string; body: string; version: number; status: string; updated_at: string;
}, company: string) {
  const paragraphs = policy.body.replaceAll("\r\n", "\n").split(/\n{2,}/).filter((part) => part.trim());
  const content = paragraphs.map((paragraph) => paragraph.split("\n").map((line, index) => {
    const heading = /^\d+\.\s+\S/.test(line);
    if (heading) return `<h2>${htmlText(line)}</h2>`;
    return `<p class="${index > 0 ? "continuation" : ""}">${htmlText(line)}</p>`;
  }).join("")).join('<div class="paragraph-break"></div>');
  const updated = new Date(policy.updated_at);
  const date = Number.isFinite(updated.valueOf()) ? updated.toISOString().slice(0, 10) : "Unavailable";
  const status = policy.status === "approved" ? "Approved" : policy.status === "archived" ? "Archived" : "Draft — pending approval";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${htmlText(policy.title)} · ${htmlText(company)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f6fb;color:#16233b;font:15px/1.65 Arial,Helvetica,sans-serif}
.document{max-width:850px;margin:36px auto;background:white;border:1px solid #dce3ee}
header{padding:34px 42px 28px;border-top:7px solid #2456cc;border-bottom:1px solid #dce3ee}
.brand{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#52627d}
.company{font-size:16px;font-weight:700;margin:18px 0 5px}
h1{font-size:30px;line-height:1.18;letter-spacing:-.02em;margin:0 0 20px;color:#101d35}h1,.company,footer{overflow-wrap:anywhere}
.metadata{display:flex;flex-wrap:wrap;gap:8px 24px;font-size:12px;color:#40516e}
.status{font-weight:700}main{padding:28px 42px 40px}
h2{font-size:18px;line-height:1.35;margin:24px 0 12px;break-after:avoid}
p{margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3}
p.continuation{margin-top:-6px}.paragraph-break{height:9px}
footer{margin:0 42px;padding:16px 0 22px;border-top:1px solid #dce3ee;color:#52627d;font-size:11px}
@page{size:A4;margin:18mm}
@media print{body{background:white;font-size:11pt}.document{max-width:none;margin:0;border:0}header{padding:10px 0 20px;break-inside:avoid}main{padding:8px 0 20px}footer{margin:0;padding-bottom:0}h1{font-size:24pt}}
@media(max-width:560px){.document{margin:0;border:0}header{padding:26px 22px}main{padding:18px 22px}footer{margin:0 22px}h1{font-size:25px}}
</style></head><body><div class="document">
<header><div class="brand">Compliance Pilot by Avero</div><div class="company">${htmlText(company)}</div>
<h1>${htmlText(policy.title)}</h1><div class="metadata"><span>Version ${policy.version}</span>
<span class="status">${status}</span><span>Last saved ${date} UTC</span></div></header>
<main>${content}</main>
<footer>${htmlText(company)} · ${htmlText(policy.title)} · Version ${policy.version}<br>Prepared with Compliance Pilot by Avero</footer>
</div></body></html>`;
}
