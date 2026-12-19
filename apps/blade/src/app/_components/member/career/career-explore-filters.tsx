"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";

import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";

import type { ExploreFilters } from "./params";
import { useNavigationRouter } from "~/app/_components/shared/route-transition-link";
import { CareerLocationFilter } from "./career-location-filter";
import { exploreHref } from "./params";

const TYPING_DELAY_MS = 250;
const selectClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CareerExploreFilters({
  activeCount,
  cityLabel,
  filters,
}: {
  activeCount: number;
  cityLabel: string | null;
  filters: ExploreFilters;
}) {
  const id = useId();
  const router = useNavigationRouter();
  const [open, setOpen] = useState(false);

  // The controls run ahead of the URL, so a second change made while the first
  // is loading builds on it. When something else changes the URL (Clear
  // filters, the tab link), the controls follow the URL instead.
  const urlHref = exploreHref(filters);
  const [draft, setDraft] = useState(filters);
  const [seenHref, setSeenHref] = useState(urlHref);
  const [requestedHref, setRequestedHref] = useState(urlHref);
  if (seenHref !== urlHref) {
    setSeenHref(urlHref);
    if (requestedHref !== urlHref) {
      setRequestedHref(urlHref);
      setDraft(filters);
    }
  }

  const timer = useRef<number>(undefined);
  useEffect(() => {
    // A slow navigation can leave this form mounted past the typing delay.
    function cancelSearch() {
      window.clearTimeout(timer.current);
    }
    function onLinkClick(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>(
        "a[href]:not([target])",
      );
      // A link to this same page leaves the form up, so its search still runs.
      if (link && link.href !== window.location.href) cancelSearch();
    }
    document.addEventListener("click", onLinkClick);
    window.addEventListener("popstate", cancelSearch);
    return () => {
      cancelSearch();
      document.removeEventListener("click", onLinkClick);
      window.removeEventListener("popstate", cancelSearch);
    };
  }, []);

  function apply(next: ExploreFilters) {
    window.clearTimeout(timer.current);
    const href = exploreHref(next);
    setRequestedHref(href);
    router.replace(href, { scroll: false });
  }

  function change(patch: Partial<ExploreFilters>) {
    const next = { ...draft, ...patch, page: 1 };
    setDraft(next);
    apply(next);
  }

  function changeText(patch: Partial<ExploreFilters>) {
    const next = { ...draft, ...patch, page: 1 };
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apply(next), TYPING_DELAY_MS);
  }

  return (
    <form
      role="search"
      aria-label="Jobs"
      className="grid gap-3 border-b border-border px-4 py-4 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        apply(draft);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Label htmlFor={`${id}-query`} className="sr-only">
            Search jobs
          </Label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={`${id}-query`}
            className="min-h-11 pl-9"
            placeholder="Role or company"
            maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
            value={draft.query ?? ""}
            onChange={(event) => changeText({ query: event.target.value })}
          />
        </div>
        <select
          aria-label="Sort jobs"
          className={selectClass}
          value={draft.sort}
          onChange={(event) => {
            const sort = JOB_BOARD.JOB_SORTS.find(
              (option) => option === event.target.value,
            );
            if (sort) change({ sort });
          }}
        >
          {JOB_BOARD.JOB_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {JOB_BOARD.JOB_SORT_LABELS[sort]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 lg:hidden"
          aria-controls={`${id}-filters`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filters{activeCount > 0 ? ` (${activeCount})` : ""}
          <ChevronDown
            className={cn("size-4", open && "rotate-180")}
            aria-hidden="true"
          />
        </Button>
      </div>
      <div
        id={`${id}-filters`}
        className={cn(
          "gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-5",
          open ? "grid" : "hidden",
        )}
      >
        <FilterSelect
          label="Type"
          allLabel="All types"
          options={JOB_BOARD.JOB_TRACKS}
          getLabel={(track) => JOB_BOARD.JOB_TRACK_LABELS[track]}
          value={draft.track}
          onChange={(track) => change({ track })}
        />
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${id}-company`}>Company</Label>
          <Input
            id={`${id}-company`}
            className="min-h-11"
            placeholder="Any company"
            maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
            value={draft.companyQuery ?? ""}
            onChange={(event) =>
              changeText({ companyQuery: event.target.value })
            }
          />
        </div>
        <FilterSelect
          label="Category"
          allLabel="All categories"
          options={JOB_BOARD.JOB_CATEGORIES}
          getLabel={(category) =>
            JOB_BOARD.JOB_CATEGORY_DEFINITIONS[category].label
          }
          value={draft.category}
          onChange={(category) => change({ category })}
        />
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${id}-location`}>Location</Label>
          <CareerLocationFilter
            id={`${id}-location`}
            value={draft.location}
            selectedCity={
              filters.location && cityLabel
                ? { label: cityLabel, value: filters.location }
                : null
            }
            onChange={(location) => change({ location })}
          />
        </div>
        <FilterSelect
          label="Posted by company"
          allLabel="Any time"
          options={JOB_BOARD.JOB_POSTED_WITHIN}
          getLabel={(period) => JOB_BOARD.JOB_POSTED_WITHIN_LABELS[period]}
          value={draft.postedWithin}
          onChange={(postedWithin) => change({ postedWithin })}
        />
      </div>
    </form>
  );
}

function FilterSelect<Option extends string>({
  allLabel,
  getLabel,
  label,
  onChange,
  options,
  value,
}: {
  allLabel: string;
  getLabel: (option: Option) => string;
  label: string;
  onChange: (option: Option | undefined) => void;
  options: readonly Option[];
  value: Option | undefined;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className={selectClass}
        value={value ?? ""}
        onChange={(event) =>
          onChange(options.find((option) => option === event.target.value))
        }
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {getLabel(option)}
          </option>
        ))}
      </select>
    </div>
  );
}
