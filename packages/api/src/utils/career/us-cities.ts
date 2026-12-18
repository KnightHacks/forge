import { US_CITIES_2025 } from "../../data/us-cities-2025";

export interface UsCity {
  key: string;
  label: string;
  distinctLabel?: string;
  latitude: number;
  longitude: number;
  name: string;
  state: string;
}

const cities: UsCity[] = US_CITIES_2025.map(
  ([key, name, state, latitude, longitude]) => ({
    key,
    label: `${name}, ${state}`,
    latitude,
    longitude,
    name,
    state,
  }),
);

const citiesByKey = new Map(cities.map((city) => [city.key, city]));

// Some Census places share both name and state. Keep the usual label for
// profiles and offer pickers a stable distinction only for those places.
function distinguishRepeatedLabels() {
  const firstByLabel = new Map<string, UsCity>();
  for (const city of cities) {
    const first = firstByLabel.get(city.label);
    if (first) {
      first.distinctLabel = `${first.label} · Census ${first.key}`;
      city.distinctLabel = `${city.label} · Census ${city.key}`;
    } else {
      firstByLabel.set(city.label, city);
    }
  }
}
distinguishRepeatedLabels();

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function searchUsCities(query: string, limit: number) {
  const normalized = normalizeSearch(query);
  if (!normalized) return [];

  const terms = normalized.split(" ");
  function rank(city: UsCity) {
    if (
      normalizeSearch(city.label) === normalized ||
      (city.distinctLabel && normalizeSearch(city.distinctLabel) === normalized)
    )
      return 0;
    return normalizeSearch(city.name) === normalized ? 1 : 2;
  }
  return cities
    .filter((city) => {
      if (
        city.distinctLabel &&
        normalizeSearch(city.distinctLabel).startsWith(normalized)
      )
        return true;
      const haystack = normalizeSearch(city.label);
      return terms.every((term) => haystack.includes(term));
    })
    .sort((first, second) => {
      return (
        rank(first) - rank(second) ||
        normalizeSearch(first.name).localeCompare(
          normalizeSearch(second.name),
        ) ||
        first.state.localeCompare(second.state)
      );
    })
    .slice(0, Math.max(0, limit));
}

// A few Census places share a name within a state; the first listed wins.
const citiesByNameAndState = new Map<string, UsCity>();
for (const city of cities) {
  const key = `${normalizeSearch(city.name)}|${city.state}`;
  if (!citiesByNameAndState.has(key)) citiesByNameAndState.set(key, city);
}

/** Exact lookup by city name and two-letter state code, ignoring case/punctuation. */
export function findUsCity(name: string, state: string) {
  return (
    citiesByNameAndState.get(
      `${normalizeSearch(name)}|${state.toUpperCase()}`,
    ) ?? null
  );
}

export function getUsCity(key: string) {
  return citiesByKey.get(key) ?? null;
}

export function hasUsCity(key: string) {
  return citiesByKey.has(key);
}
