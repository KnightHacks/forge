import type { RouterOutputs } from "@forge/api";

import type { ExploreFilters } from "./params";
import { clubDateKey, formatClubDate } from "~/lib/dates";
import { REMOTE_US_LOCATION } from "./params";

export type JobSummary =
  RouterOutputs["jobBoard"]["searchJobs"]["jobs"][number];

const DAY_MS = 24 * 60 * 60 * 1000;

/** "today", "yesterday", "5 days ago", then a plain date. */
export function daysAgo(date: Date, now = new Date()) {
  const days = Math.round(
    (Date.parse(clubDateKey(now)) - Date.parse(clubDateKey(date))) / DAY_MS,
  );
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days < 14 ? `${days} days ago` : formatClubDate(date);
}

export function postedLabel(job: Pick<JobSummary, "postedAt">) {
  return job.postedAt
    ? `Posted ${daysAgo(job.postedAt)}`
    : "Posted date not listed";
}

/** Rows show the date being sorted or filtered by, so the results make sense. */
export function jobDateLabel(
  job: Pick<JobSummary, "firstSeenAt" | "postedAt">,
  { postedWithin, sort }: Pick<ExploreFilters, "postedWithin" | "sort">,
) {
  return sort === "newest" && !postedWithin
    ? `Added ${daysAgo(job.firstSeenAt)}`
    : postedLabel(job);
}

/** Readable location names, with the one being filtered by first. */
export function jobLocationLabels(
  locations: JobSummary["locations"],
  filter?: ExploreFilters["location"],
) {
  function matches({ cityKey, kind, state }: (typeof locations)[number]) {
    if (!filter) return false;
    if (filter === REMOTE_US_LOCATION) return kind === "remote_us";
    return cityKey === filter || state === filter;
  }
  const labels = [...locations]
    .sort((a, b) => Number(matches(b)) - Number(matches(a)))
    .map(({ cityName, kind, sourceText, state }) => {
      if (kind === "remote_us") return "Remote (U.S.)";
      return cityName && state ? `${cityName}, ${state}` : sourceText;
    });
  return [...new Set(labels)];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  bull: "•",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  rsquo: "’",
};

function decodeEntities(text: string) {
  return text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? entity;
      const code = decimal ? Number(decimal) : parseInt(hex ?? "", 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );
}

/**
 * Sources send descriptions as plain text, HTML, or HTML with its tags escaped.
 * This turns all three into text for React to render. It is not a sanitizer, so
 * never pass the result to `dangerouslySetInnerHTML`.
 */
export function jobDescriptionText(description: string) {
  // With real tags present, an escaped one is text to show, such as Array<T>.
  const escaped =
    /&lt;\/?[a-z]/i.test(description) && !/<\/?[a-z][^>]*>/i.test(description);
  const source = escaped ? decodeEntities(description) : description;
  const text = source
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\b[^>]*>|<\/(?:div|li|tr)\s*>/gi, "\n")
    .replace(/<\/(?:h[1-6]|ol|p|ul)\s*>/gi, "\n\n")
    .replace(/<\/?[a-z][^>]*>/gi, "");
  return decodeEntities(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/•\s+/g, "• ")
    .replace(/\n{2,}(?=• )/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type JobDescriptionBlock =
  | { kind: "heading" | "text"; text: string }
  | { items: string[]; kind: "list" };

const BULLET = /^[•▪◦*-]\s+/;
const HEADING_MAX_LENGTH = 60;

/**
 * Splits description text into headings, lists and paragraphs. Sources mark
 * headings in too many ways to trust their tags, so a heading here is a short
 * line with more text after it that doesn't end like a sentence.
 */
export function jobDescriptionBlocks(text: string) {
  const lines = text.split("\n").filter((line) => line.trim());
  const blocks: JobDescriptionBlock[] = [];
  for (const [index, line] of lines.entries()) {
    const last = blocks.at(-1);
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, "");
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ items: [item], kind: "list" });
      continue;
    }
    const heading =
      line.length <= HEADING_MAX_LENGTH &&
      index < lines.length - 1 &&
      last?.kind !== "heading" &&
      !/[.,;!]$|:\s/.test(line);
    blocks.push({ kind: heading ? "heading" : "text", text: line });
  }
  return blocks;
}
