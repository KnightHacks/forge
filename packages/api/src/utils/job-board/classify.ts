import type { JOB_BOARD } from "@forge/consts";

// Category rules ported from CS Job Poster `outsource/categories.py`; track
// signals from `job_bot/filters.py` (#633). Categories never exclude a job.

const ROLE_PATTERNS = {
  pm: String.raw`(?:product|program|project) (?:\w+ ){0,2}(?:manager|management)|\b[at]?pm\b`,
  quant: String.raw`quant(?:itative)?(?: |$)|algorithmic trad(?:er|ing)`,
  design: String.raw`\b(?:ux|ui)\b|user (?:experience|interface)|product design|interaction design`,
  data_ai:
    String.raw`data (?:engineer|scien)|machine learning|\b(?:ml|ai|nlp)\b|` +
    String.raw`artificial intelligence|deep learning|computer vision|applied (?:scientist|research)`,
  it_security:
    String.raw`cyber ?security|information security|security (?:analyst|operations)|` +
    String.raw`soc analyst|penetration test|\b(?:it|help ?desk|sysadmin)\b|` +
    String.raw`(?:systems?|network|cloud|database) administrat|technical support|` +
    String.raw`desktop support|network engineer`,
  hardware:
    String.raw`hardware|electrical|electronics|\b(?:fpga|asic|rtl|vlsi)\b|` +
    String.raw`chip design|semiconductor|silicon|robotics|mechatronics|physical systems`,
  swe:
    String.raw`software|\bswe\b|front ?end|back ?end|full ?stack|developer|programmer|` +
    String.raw`mobile|embedded|firmware|platform engineer|site reliability|\bsre\b|` +
    String.raw`dev ?ops|devsecops|test automation|automation (?:test |qa )?engineer|` +
    String.raw`\bsdet\b|quality assurance engineer|cloud engineer|gameplay`,
  analyst: String.raw`analyst|analytics|business intelligence|\bbi\b`,
} satisfies Record<Exclude<JOB_BOARD.JobCategory, "other">, string>;

type PatternKey = keyof typeof ROLE_PATTERNS;

const ROLE_REGEXES = Object.fromEntries(
  Object.entries(ROLE_PATTERNS).map(([key, pattern]) => [
    key,
    new RegExp(String.raw`\b(?:${pattern})`),
  ]),
) as Record<PatternKey, RegExp>;

function normalizeText(text: string) {
  return text
    .replace(/<[^>]+>/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const matches = (text: string, key: PatternKey) => ROLE_REGEXES[key].test(text);

export function classifyCategory(
  title: string,
  description = "",
): JOB_BOARD.JobCategory {
  const titleText = normalizeText(title);
  // The pronoun "it" is not evidence of an IT role in a description.
  const summaryText = normalizeText(description.replace(/\b[Ii]t\b/g, ""));

  // Specific families precede the broad software bucket.
  for (const key of ["pm", "quant", "design", "data_ai"] as const) {
    if (matches(titleText, key)) return key;
  }
  if (matches(titleText, "analyst")) {
    return matches(titleText, "it_security") ? "it_security" : "analyst";
  }
  if (/\b(?:software|firmware|embedded software)\b/.test(titleText)) {
    return "swe";
  }
  for (const key of ["it_security", "analyst", "hardware", "swe"] as const) {
    if (matches(titleText, key)) return key;
  }
  if (titleText.includes("security engineer")) return "it_security";
  if (/\bsystems? engineer/.test(titleText)) {
    for (const key of ["it_security", "hardware"] as const) {
      if (matches(summaryText, key)) return key;
    }
    return "swe";
  }
  // Only trust a description that points to exactly one family.
  const summaryMatches = (Object.keys(ROLE_PATTERNS) as PatternKey[]).filter(
    (key) => matches(summaryText, key),
  );
  return summaryMatches.length === 1 && summaryMatches[0]
    ? summaryMatches[0]
    : "other";
}

const INTERNSHIP_SIGNAL = /\b(?:intern|internship|co ?op)\b/;
const NEW_GRAD_SIGNAL =
  /\b(?:new grad|new graduate|entry level|early career|graduate|(?:software (?:engineer|developer)) (?:i|1))\b/;
// "manager" and "lead" are left out: "Product Manager Intern" is a student role.
const SENIORITY_SIGNAL =
  /\b(?:senior|sr|staff|principal|director|vp|architect|head of)\b/;
// Staff who hire students or run their program: "Intern Program Manager",
// "Early Career Recruiting Lead". Read from the raw title, because punctuation
// tells them from a student role such as "Intern, Program Manager".
const STUDENT_PROGRAM_STAFF = new RegExp(
  String.raw`\b(?:intern(?:ship)?s?|co-?ops?)\s+(?:program(?:me)?s?\s+)?(?:manager|coordinator|director)\b|` +
    String.raw`\b(?:intern(?:ship)?s?|co-?ops?|early careers?|new grads?|graduates?|university|campus)\s+` +
    String.raw`(?:recruiter|(?:recruiting|recruitment|talent acquisition)\s+(?:manager|lead|coordinator|specialist|partner|director))\b`,
  "i",
);
// A student who works on that team: "University Recruiter Intern", "Intern,
// Campus Recruiter". Not "University Recruiter, Intern Programs".
const RECRUITING_INTERN =
  /^(?:.*\s)?(?:intern|internship|co-?op)\s*[,:(\u2013\u2014-]|(?:recruiter|manager|lead|coordinator|specialist|partner|director)\b.*\b(?:intern|internship|co-?op)\s*(?:$|[,:()\u2013\u2014-])/i;

/**
 * The track for a listing, or null when it isn't a student role. A source
 * scoped to one track (curated GitHub lists) is trusted as-is.
 */
export function classifyTrack(
  title: string,
  hint?: JOB_BOARD.JobTrack,
): JOB_BOARD.JobTrack | null {
  if (hint) return hint;
  if (STUDENT_PROGRAM_STAFF.test(title) && !RECRUITING_INTERN.test(title)) {
    return null;
  }
  const text = normalizeText(title);
  if (INTERNSHIP_SIGNAL.test(text)) return "internship";
  if (SENIORITY_SIGNAL.test(text)) return null;
  if (NEW_GRAD_SIGNAL.test(text)) return "new_grad";
  return null;
}

// ---- Internship season ----

const SEASON_WORD = String.raw`summer|fall|autumn|winter|spring`;
const YEAR = String.raw`(?:20)?\d{2}`;
// "Winter/Spring 2027" and "2027 Summer" both name a year for every season.
const SEASON_RUN = new RegExp(
  String.raw`(?:\b(20\d{2})\s+)?\b((?:${SEASON_WORD})(?:\s*(?:/|,|&|and|or|-)\s*(?:${SEASON_WORD}))*)\b(?:\s*['’]?\s*(${YEAR})\b)?`,
  "gi",
);
// The Java framework, not a term.
const NOT_A_SEASON = /^spring\s+(?:boot|framework|batch|cloud|mvc)\b/i;
// Calendar order within a year: Winter 2027 is January to April.
const SEASON_ORDER = ["Winter", "Spring", "Summer", "Fall"];

function fullYear(year: string | undefined) {
  if (!year) return "";
  return year.length === 2 ? `20${year}` : year;
}

/** Every season named in the text, as "Summer 2027" or "Fall" with no year. */
function seasonsIn(html: string, dateBare = true): string[] {
  const text = html.replace(/<[^>]+>/g, " ");
  const found: string[] = [];
  for (const match of text.matchAll(SEASON_RUN)) {
    if (NOT_A_SEASON.test(text.slice(match.index))) continue;
    const year = fullYear(match[3] ?? match[1]);
    for (const word of (match[2] ?? "").split(/[^a-z]+/i).filter(Boolean)) {
      const lower = word.toLowerCase();
      if (!SEASON_WORD.split("|").includes(lower)) continue;
      const season =
        lower === "autumn"
          ? "Fall"
          : lower.charAt(0).toUpperCase() + lower.slice(1);
      found.push(year ? `${season} ${year}` : season);
    }
  }
  // "Summer Internship 2027": a lone year elsewhere dates the bare seasons.
  const years = new Set(text.match(/\b20\d{2}\b/g));
  const [onlyYear] = dateBare && years.size === 1 ? years : [];
  const dated = found.map((season) =>
    season.includes(" ") || !onlyYear ? season : `${season} ${onlyYear}`,
  );
  // "Summer Institute - Summer 2027" names one season, not two.
  return [...new Set(dated)].filter(
    (season) =>
      season.includes(" ") ||
      !dated.some((other) => other.startsWith(`${season} `)),
  );
}

/** A season or term field some sources give (Simplify's "Terms", a JSON `season`). */
function sourceSeasonText(data: Record<string, unknown>): string | null {
  if (data.season_inferred === true) return null;
  for (const [key, value] of Object.entries(data)) {
    if (!/^(?:terms?|seasons?)$/i.test(key)) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value))
      return value.filter((item) => typeof item === "string").join(", ");
  }
  return null;
}

const bySeason = (a: string, b: string) =>
  (a.split(" ")[1] ?? "").localeCompare(b.split(" ")[1] ?? "") ||
  SEASON_ORDER.indexOf(a.split(" ")[0] ?? "") -
    SEASON_ORDER.indexOf(b.split(" ")[0] ?? "");

/**
 * The seasons an internship runs in, or none when nothing says. A source
 * field wins, then the title; a description counts only when it names one
 * season with a year, since text like "we hire every summer and fall" is
 * common. ponytail: worked out when the post is built, not stored; saving it
 * on the job (a column) would allow filtering and alerts by season.
 */
export function classifySeasons(
  title: string,
  description: string | null,
  sourceData: readonly (Record<string, unknown> | null)[] = [],
): string[] {
  for (const data of sourceData) {
    const text = data && sourceSeasonText(data);
    const seasons = text ? seasonsIn(text) : [];
    if (seasons.length) return seasons.sort(bySeason);
  }
  const fromTitle = seasonsIn(title);
  if (fromTitle.length) return fromTitle.sort(bySeason);
  // A year anywhere in a long description says nothing about a bare season.
  const fromDescription = seasonsIn(description ?? "", false).filter((season) =>
    season.includes(" "),
  );
  return fromDescription.length === 1 ? fromDescription : [];
}

/**
 * Whether both openings name a season and none is shared, so they are separate
 * openings. "Summer" with no year may be any summer.
 */
export function seasonsDiffer(a: readonly string[], b: readonly string[]) {
  if (a.length === 0 || b.length === 0) return false;
  return !a.some((one) =>
    b.some(
      (other) =>
        one === other ||
        one.startsWith(`${other} `) ||
        other.startsWith(`${one} `),
    ),
  );
}
