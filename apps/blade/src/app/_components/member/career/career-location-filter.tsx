"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { ResponsiveComboBox } from "@forge/ui/responsive-combo-box";

import { api } from "~/trpc/react";
import { REMOTE_US_LOCATION } from "./params";

interface LocationOption {
  label: string;
  searchText?: string;
  value: string;
}

const ANY_LOCATION = "any";
const baseOptions: LocationOption[] = [
  { label: "Any location", value: ANY_LOCATION },
  { label: "Remote (U.S.)", value: REMOTE_US_LOCATION },
  ...Object.entries(JOB_BOARD.US_STATE_NAMES)
    .map(([value, label]) => ({
      label,
      searchText: `${label} (${value})`,
      value,
    }))
    .sort((a, b) => a.label.localeCompare(b.label)),
];

/** One box for a U.S. city, a whole state, or U.S. remote. */
export function CareerLocationFilter({
  id,
  onChange,
  selectedCity,
  value,
}: {
  id: string;
  onChange: (value: string | undefined) => void;
  selectedCity: LocationOption | null;
  value: string | undefined;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const term = search.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const cities = api.career.searchUsCities.useQuery(
    { limit: 25, query },
    { enabled: query.length >= 2 && query.length <= 80 },
  );
  const options = [...baseOptions];
  if (selectedCity) options.push(selectedCity);
  for (const city of cities.data ?? []) {
    if (city.key === selectedCity?.value) continue;
    const label = city.distinctLabel ?? city.label;
    // The server already matched these, so the box must not drop one over
    // punctuation ("Orlando,FL").
    options.push({ label, searchText: `${label} ${query}`, value: city.key });
  }

  let emptyMessage = "No U.S. city or state matches.";
  if (term.length < 2) emptyMessage = "Keep typing to search cities.";
  else if (query !== term || cities.isFetching) emptyMessage = "Searching…";
  else if (cities.isError) emptyMessage = "City search is unavailable.";

  // The shared box has no arrow, so this one adds it to match the other filters.
  return (
    <div className="relative">
      <ResponsiveComboBox
        triggerId={id}
        triggerClassName={cn(
          "min-h-11 pr-9",
          !value && "text-muted-foreground",
        )}
        buttonPlaceholder="Any location"
        inputPlaceholder="City, state, or remote"
        emptyMessage={emptyMessage}
        items={options}
        maxResults={options.length}
        value={value ?? ANY_LOCATION}
        getItemValue={(option) => option.value}
        getItemLabel={(option) => option.label}
        getItemSearchValue={(option) => option.searchText ?? option.label}
        renderItem={(option) => option.label}
        onSearchValueChange={setSearch}
        onValueChange={(next) =>
          onChange(next === ANY_LOCATION ? undefined : next)
        }
      />
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2"
        aria-hidden="true"
      />
    </div>
  );
}
