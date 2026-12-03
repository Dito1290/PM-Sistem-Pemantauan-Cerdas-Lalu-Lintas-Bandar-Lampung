/**
 * CSV for Excel set to Indonesian: semicolon between fields (the comma is the
 * decimal mark there) and a UTF-8 byte order mark so names keep their letters.
 */

type Cell = string | number;

const decimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2, useGrouping: false });

function cell(value: Cell): string {
  const text = typeof value === "number" ? decimal.format(value) : value;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return "﻿" + [header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
}

/** Hands the text to the browser as a file download. */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
