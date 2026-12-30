import { EVENTS } from "@forge/consts";
import { careerJobListingSchema } from "@forge/validators";

export function validPostedDate(candidate: Date): Date | undefined {
  const result = careerJobListingSchema.shape.postedAt.safeParse(candidate);
  return result.success ? result.data : undefined;
}

export function parsePostedDate(value: unknown): Date | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(
      text,
    )
  )
    return undefined;
  const day = text.slice(0, 10);
  const midnight = new Date(day);
  if (
    !Number.isFinite(+midnight) ||
    midnight.toISOString().slice(0, 10) !== day
  )
    return undefined;
  return validPostedDate(new Date(text));
}

export function parseJobrightDate(value: unknown): Date | undefined {
  // The provider supplies no timezone. Use UTC consistently across hosts.
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
  )
    return undefined;
  return parsePostedDate(value.replace(" ", "T") + "Z");
}

const ENGLISH_MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** A month-name date specifies a calendar day, represented at UTC midnight. */
export function parseEnglishPostedDate(value: unknown): Date | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^([a-z]+) +([0-9]{1,2}), +([0-9]{4})$/i.exec(value.trim());
  if (!match) return undefined;
  const [, name = "", day = "", year = ""] = match;
  const month = ENGLISH_MONTHS.indexOf(name.toLowerCase()) + 1;
  if (month === 0) return undefined;
  return parsePostedDate(
    `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`,
  );
}

export function parseRelativePostedDate(
  value: unknown,
  fetchedAt: Date,
  format: "workday" | "github",
): Date | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim().toLowerCase();
  let days: number;
  if (format === "workday") {
    const count = /^posted (\d+) days? ago$/.exec(text)?.[1];
    if (text === "posted today") days = 0;
    else if (text === "posted yesterday") days = 1;
    else if (count !== undefined) days = Number(count);
    else return undefined;
  } else {
    const age = /^(\d+)(d|mo)$/.exec(text);
    if (!age) return undefined;
    // A displayed month is approximate. Use a fixed 30-day interval.
    days = Number(age[1]) * (age[2] === "mo" ? 30 : 1);
  }
  // Relative labels have day precision. Count back from today in club time, so
  // "today" read in the evening isn't tomorrow, and keep it as a bare date.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: EVENTS.CALENDAR_TIME_ZONE,
  }).format(fetchedAt);
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() - days);
  return validPostedDate(day);
}
