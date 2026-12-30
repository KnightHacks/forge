import { JOB_BOARD } from "@forge/consts";

import { findUsCity } from "../career/us-cities";
import { stripInvisible } from "./normalize";

// U.S. scope rules ported from CS Job Poster `utils/feed_normalization.py`
// (`is_us_location`) and `utils/normalization.py` (`normalize_location`).

const STATE_CODES_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(JOB_BOARD.US_STATE_NAMES).map(([code, name]) => [
    name.toLowerCase(),
    code,
  ]),
);
const STATE_CODES = new Set(Object.values(STATE_CODES_BY_NAME));
// Longest first, so "Charleston West Virginia" resolves to WV, not VA.
const STATE_NAMES = Object.keys(STATE_CODES_BY_NAME).sort(
  (a, b) => b.length - a.length,
);

const CITY_ALIASES: Record<string, { city: string; state: string }> = {
  nyc: { city: "New York", state: "NY" },
  sf: { city: "San Francisco", state: "CA" },
  // Job feeds write a bare "LA" for the city and spell out "Louisiana".
  la: { city: "Los Angeles", state: "CA" },
};

// State names and codes are not here: they count only in a place slot (see
// `parseCityState`), or "REMOTE IN CANADA" reads IN as Indiana and
// "Canada, Washington hours" reads Washington as a state.
const EXPLICIT_US = /\bUnited States\b|\bUSA\b|\bNYC\b|\bSF\b/i;
// Case-sensitive: a case-insensitive `us`, `IN` or `OR` would turn prose
// ("join us") into U.S. evidence.
const US_ABBREVIATION = /\bUS\b|\bU\.S\.(?=\s|$|[,)\]-])/;
// Only right after a comma ("Indianapolis, IN"): a bare code mid-text is
// usually an all-caps word.
const US_STATE_CODE = new RegExp(
  String.raw`,\s*(?:${[...STATE_CODES].join("|")})\b`,
);
// "Remote (CA)" or "Remote - CA" as the whole text, with a code or a name.
const REMOTE_IN_STATE = /^remote\s*(?:\(\s*([^()]+?)\s*\)|[-\u2013]\s*(.+))$/i;
// A plain place name before a trailing state: letters, spaces, periods and
// apostrophes, hyphens only inside words ("Winston-Salem NC"). A separator
// such as " - " or "(" means the text is more than a place.
const PLACE_NAME = /^[a-z][a-z.' ]*(?:-[a-z][a-z.' ]*)*$/i;
// Cities feeds send with no country. A name that is just as likely a U.S. place
// on its own (Cambridge, Vienna, Athens, Melbourne) is left out.
const FOREIGN_CITIES = [
  "Toronto|Vancouver|Montreal|Calgary|Ottawa|Edmonton|Kitchener|Winnipeg",
  "London|Edinburgh|Dublin|Belfast|Paris|Berlin|Munich|Frankfurt|Hamburg",
  "Stuttgart|Cologne|Dusseldorf|Amsterdam|Rotterdam|Eindhoven|Utrecht|Brussels",
  "Antwerp|Zurich|Lausanne|Madrid|Barcelona|Lisbon|Milan|Turin",
  "Stockholm|Gothenburg|Copenhagen|Oslo|Helsinki|Tampere|Espoo|Warsaw|Krakow",
  "Wroclaw|Gdansk|Prague|Brno|Budapest|Bucharest|Cluj-Napoca|Sofia|Belgrade",
  "Zagreb|Ljubljana|Bratislava|Vilnius|Riga|Tallinn|Kyiv|Istanbul|Ankara",
  "Tbilisi|Batumi|Kutaisi|Yerevan|Tel Aviv|Herzliya|Haifa|Dubai|Abu Dhabi|Doha",
  "Riyadh|Nairobi|Lagos|Cape Town|Johannesburg|Casablanca",
  "Tokyo|Osaka|Kyoto|Yokohama|Seoul|Beijing|Shanghai|Shenzhen|Guangzhou",
  "Hangzhou|Hong Kong|Macau|Taipei|Hsinchu|Kuala Lumpur|Jakarta|Bangkok|Hanoi",
  "Ho Chi Minh City|Manila|Makati|Bangalore|Bengaluru|Hyderabad|Mumbai|Pune",
  "Chennai|Gurgaon|Gurugram|Noida|New Delhi|Kolkata|Karachi|Lahore|Dhaka",
  "Sydney|Brisbane|Auckland",
  "Mexico City|Guadalajara|Monterrey|Bogota|Medellin|Buenos Aires|Sao Paulo",
  "Rio de Janeiro|Montevideo",
].join("|");
// Country and region codes that feeds write after these cities and that are
// also state codes: "Berlin, DE" is Germany, "Amsterdam, NH" North Holland.
const FOREIGN_CITIES_BY_CODE: Record<string, RegExp> = {
  AR: /^Buenos Aires$/i,
  CA: /^(?:Toronto|Vancouver|Montreal|Calgary|Ottawa|Edmonton|Kitchener|Winnipeg)$/i,
  CO: /^(?:Bogota|Medellin)$/i,
  CT: /^Barcelona$/i,
  DE: /^(?:Berlin|Munich|Frankfurt|Hamburg|Stuttgart|Cologne|Dusseldorf)$/i,
  ID: /^Jakarta$/i,
  IL: /^(?:Tel Aviv|Herzliya|Haifa)$/i,
  IN: /^(?:Bangalore|Bengaluru|Hyderabad|Mumbai|Pune|Chennai|Gurgaon|Gurugram|Noida|New Delhi|Kolkata)$/i,
  MA: /^Casablanca$/i,
  NH: /^Amsterdam$/i,
  TN: /^Chennai$/i,
};
// Places in the country Georgia. Any other foreign name before a spelled-out
// "Georgia" is a U.S. town ("Dublin, Georgia").
const COUNTRY_GEORGIA = /\b(?:Tbilisi|Batumi|Kutaisi|Republic of Georgia)\b/i;
const FOREIGN = new RegExp(
  // "1350 Amsterdam Ave" is a U.S. street, not the city.
  String.raw`\b(?:${FOREIGN_CITIES})\b(?!\s+(?:Ave|Avenue|St|Street|Rd|Road|Blvd)\b)|` +
    String.raw`\b(?:Canada|Canadian|` +
    String.raw`Europe|EMEA|APAC|LATAM|Latin America|Asia|` +
    String.raw`United Kingdom|UK|(?<!New\s)England|Scotland|India|Germany|France|Ireland|Poland|Singapore|Australia|` +
    String.raw`Netherlands|Spain|Sweden|(?<!New\s)Mexico|Brazil|China|Japan|Taiwan|Israel|Italy|` +
    String.raw`Vietnam|Philippines|Pakistan|Bangladesh|Indonesia|Malaysia|Thailand|South Korea|` +
    String.raw`New Zealand|Portugal|Romania|Ukraine|Russia|Austria|Belgium|Denmark|Finland|Norway|` +
    String.raw`Switzerland|Czechia|Czech Republic|Hungary|Greece|Turkey|United Arab Emirates|UAE|` +
    String.raw`South Africa|Argentina|Chile|Colombia|Peru|Republic of Georgia|` +
    String.raw`Armenia|Azerbaijan|Kazakhstan|Lithuania|Latvia|Estonia|Bulgaria|Serbia|Croatia|` +
    String.raw`Slovenia|Slovakia|Luxembourg|Iceland|Cyprus|Moldova|Belarus|Qatar|Bahrain|` +
    String.raw`Kuwait|Oman|Saudi Arabia|Egypt|Morocco|Tunisia|Nigeria|Kenya|Ghana|Ethiopia|Uganda|` +
    String.raw`Costa Rica|Guatemala|Honduras|El Salvador|Nicaragua|Panama(?!\s+City)|Ecuador|` +
    String.raw`Uruguay|Paraguay|Bolivia|Venezuela|Dominican Republic|` +
    String.raw`Mauritius|Sri Lanka|Nepal|Cambodia|Mongolia|Macao)\b`,
  "i",
);
// Only after a comma: a bare `ON` is usually "ON-SITE", not Ontario.
const CANADIAN_PROVINCE = /,\s*(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)\b/;
// The country as an ISO code, as in "Barcelona, CT, International (ES)".
const INTERNATIONAL = /\bInternational\s*\((?!US\))[A-Z]{2}\)/;
const COUNTRY_SUFFIX = /,?\s*\b(?:united states(?: of america)?|usa|us)\.?$/i;
const COUNTRY_PREFIX = /^(?:united states|usa|us)\s*[,-]\s*/i;

export interface ParsedLocation {
  sourceText: string;
  kind: JOB_BOARD.JobLocationKind;
  cityKey: string | null;
  state: string | null;
}

/**
 * `record[key]` only for the record's own keys. A plain lookup would return
 * inherited `Object` members, so the text "constructor" would parse as a state.
 */
function ownValue<T>(record: Record<string, T>, key: string) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function stateCode(value: string) {
  const trimmed = value.trim().replace(/\.$/, "");
  if (STATE_CODES.has(trimmed.toUpperCase()) && trimmed.length === 2) {
    return trimmed.toUpperCase();
  }
  return (
    ownValue(
      STATE_CODES_BY_NAME,
      trimmed.toLowerCase().replace(/\s+state$/, ""),
    ) ?? null
  );
}

/**
 * Georgia is also a country: "<City>, Georgia" spelled out is U.S. unless the
 * city is a known place in the country Georgia ("Tbilisi, Georgia"). A city
 * lookup would be stricter, but Census names Augusta, Athens and Macon as
 * consolidated governments, so it would drop real Georgia cities.
 */
function verifiedPlace(city: string, stateText: string, state: string) {
  const spelledGeorgia =
    stateText
      .trim()
      .toLowerCase()
      .replace(/\s+state$/, "") === "georgia";
  // Together, so "Republic of" + "Georgia" is caught as well as "Tbilisi".
  if (spelledGeorgia && COUNTRY_GEORGIA.test(`${city} ${stateText}`)) {
    return null;
  }
  return { city, state };
}

/** "Austin TX" or "Seattle Washington": a plain place name, then a state. */
function parseSpacedPlace(value: string) {
  const lowered = value.toLowerCase();
  const name = STATE_NAMES.find((candidate) =>
    lowered.endsWith(` ${candidate}`),
  );
  const code = /^(.+?)\s+([A-Z]{2})$/.exec(value);
  const [city, stateText, state] = name
    ? [
        value.slice(0, -name.length - 1).trim(),
        name,
        ownValue(STATE_CODES_BY_NAME, name),
      ]
    : code?.[2] && STATE_CODES.has(code[2])
      ? [code[1]?.trim(), code[2], code[2]]
      : [];
  // "Remote CA" or "Remote in Texas" is a work arrangement, not a place.
  if (!city || !stateText || !state || !PLACE_NAME.test(city)) return null;
  if (/\b(?:remote|hybrid|on-?site)\b/i.test(city)) return null;
  return verifiedPlace(city, stateText, state);
}

/** "City, ST", "City, State", "ST", "State", or a city alias; null when none fits. */
function parseCityState(text: string) {
  const alias = ownValue(CITY_ALIASES, text.toLowerCase());
  if (alias) return alias;

  const value = text
    .replace(COUNTRY_SUFFIX, "")
    .replace(COUNTRY_PREFIX, "")
    .trim();
  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  // Country-first "United States, Washington, Redmond" arrives as "Washington, Redmond".
  if (parts.length >= 2 && COUNTRY_PREFIX.test(text)) {
    const state = stateCode(parts[0] ?? "");
    if (state) return { city: parts.slice(1).join(" "), state };
  }
  if (parts.length >= 2) {
    const last = parts.at(-1) ?? "";
    const state = stateCode(last);
    if (state) return verifiedPlace(parts.slice(0, -1).join(" "), last, state);
  }
  if (parts.length === 1 && parts[0]) {
    const state = stateCode(parts[0]);
    if (state) return { city: null, state };
    return parseSpacedPlace(parts[0]);
  }
  return null;
}

function remoteState(text: string) {
  const match = REMOTE_IN_STATE.exec(text.trim());
  const place = match?.[1] ?? match?.[2];
  return place ? stateCode(place) : null;
}

function hasUsEvidence(text: string) {
  return (
    EXPLICIT_US.test(text) ||
    US_ABBREVIATION.test(text) ||
    US_STATE_CODE.test(text) ||
    remoteState(text) !== null ||
    // "City, st" in any case: a state in the city/state slot, not prose.
    parseCityState(text) !== null
  );
}

/**
 * A foreign city whose country or region code looks like a state. Text that
 * names the U.S. is not one, and neither is a town in another state, which the
 * city table may lack ("Berlin, CT").
 */
function hasForeignRegionCode(text: string) {
  const [, city, code] = /^([^,]+),\s*([A-Z]{2})\b/.exec(text) ?? [];
  return Boolean(
    city &&
    code &&
    ownValue(FOREIGN_CITIES_BY_CODE, code)?.test(city.trim()) &&
    !findUsCity(city, code) &&
    !EXPLICIT_US.test(text) &&
    !US_ABBREVIATION.test(text),
  );
}

/**
 * Whether a location's text is explicitly outside the U.S. Any U.S. evidence
 * wins, so "London, KY" and "Austin, TX or Toronto, ON" stay in scope.
 */
export function isForeignLocation(sourceText: string) {
  // "Zürich" and "São Paulo" match their plain spellings.
  const text = sourceText.normalize("NFKD").replace(/\p{M}/gu, "").trim();
  if (INTERNATIONAL.test(text) || hasForeignRegionCode(text)) return true;
  return (
    (FOREIGN.test(text) || CANADIAN_PROVINCE.test(text)) && !hasUsEvidence(text)
  );
}

/**
 * One location text as a `JobLocation`. Remote alone isn't U.S. evidence, and
 * anything unresolved stays `unknown` with its original text.
 */
export function parseLocation(sourceText: string): ParsedLocation {
  const text = sourceText.replace(/\s+/g, " ").trim();
  const unknown: ParsedLocation = {
    sourceText: text,
    kind: "unknown",
    cityKey: null,
    state: null,
  };

  if (/\bremote\b/i.test(text)) {
    return hasUsEvidence(text) ? { ...unknown, kind: "remote_us" } : unknown;
  }

  const stripped = text
    .replace(/^(?:hybrid|on-?site|in office)\s*[-:(]\s*/i, "")
    .replace(/\)$/, "");
  const parsed = parseCityState(stripped);
  if (!parsed) return unknown;

  const city = parsed.city ? findUsCity(parsed.city, parsed.state) : null;
  if (city) {
    return {
      sourceText: text,
      kind: "city",
      cityKey: city.key,
      state: city.state,
    };
  }
  return {
    sourceText: text,
    kind: "state",
    cityKey: null,
    state: parsed.state,
  };
}

/**
 * Splits one text that lists several places ("Austin, TX / Remote - US",
 * "Austin, TX or Toronto, ON"). An "or" splits only when it is lowercase (so
 * "Salem, OR" stays whole) and every side is a "City, ST" place (so
 * "US or Canada (Remote)" stays one remote location).
 */
export function splitLocationTexts(texts: string[]) {
  return texts
    .map((text) =>
      // Older imports kept a collapsed list's label: "4 locationsAustin, TX".
      stripInvisible(text).replace(/^\s*\d+ locations(?=[A-Z])/, ""),
    )
    .flatMap((text) => text.split(/\s*(?:;|\||\s\/\s|<br\s*\/?>)\s*/i))
    .flatMap((text) => {
      const sides = text.split(/\s+or\s+/);
      return sides.length > 1 && sides.every((side) => side.includes(","))
        ? sides
        : [text];
    })
    .map((text) => text.trim())
    .filter(Boolean);
}

/** The separate places in these texts, without the ones outside the U.S. */
export function usLocationTexts(texts: string[]) {
  return splitLocationTexts(texts).filter((text) => !isForeignLocation(text));
}

/** Work arrangement implied by the location texts, when they say. */
export function workArrangement(
  texts: string[],
): JOB_BOARD.JobWorkArrangement | null {
  const joined = texts.join(" ");
  if (/\bremote\b/i.test(joined)) return "remote";
  if (/\bhybrid\b/i.test(joined)) return "hybrid";
  return null;
}
