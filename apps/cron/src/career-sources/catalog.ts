import { readFileSync } from "node:fs";

import type { DirectAtsSeedRow } from "./direct-ats";

const SEED_URL = new URL("./company-watchlist-seed.csv", import.meta.url);

/** Parse RFC 4180-style CSV records, including quoted commas and escaped quotes. */
export function parseCompanyWatchlistCsv(csv: string): DirectAtsSeedRow[] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && csv[index + 1] === "\n") index += 1;
      row.push(field);
      records.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (quoted)
    throw new Error(
      "Company watchlist CSV contains an unterminated quoted field.",
    );
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  const [header, ...data] = records;
  if (!header) throw new Error("Company watchlist CSV is empty.");
  const columns = new Map(header.map((name, index) => [name.trim(), index]));
  for (const required of ["company", "careers_url", "tier", "active"]) {
    if (!columns.has(required))
      throw new Error(`Company watchlist CSV is missing ${required}.`);
  }
  const fieldAt = (values: string[], name: string) => {
    const index = columns.get(name);
    if (index === undefined)
      throw new Error(`Company watchlist CSV is missing ${name}.`);
    return values[index] ?? "";
  };
  return data
    .filter((values) => values.some((value) => value.trim()))
    .map((values) => ({
      company: fieldAt(values, "company"),
      careersUrl: fieldAt(values, "careers_url"),
      tier: fieldAt(values, "tier"),
      active: fieldAt(values, "active"),
    }));
}

export function loadCompanyWatchlist(): DirectAtsSeedRow[] {
  return parseCompanyWatchlistCsv(readFileSync(SEED_URL, "utf8"));
}
