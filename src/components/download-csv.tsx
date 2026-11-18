"use client";

import { csvDocument } from "@/lib/exports/documents";

export function DownloadCsv({ filename, rows }: { filename: string; rows: (string | number | null)[][] }) {
  function download() {
    const csv = csvDocument(rows);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <button type="button" className="button" onClick={download}>Download CSV</button>;
}
