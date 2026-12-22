"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";

import type { ExploreFilters } from "./params";
import {
  RouteTransitionLink,
  useNavigationRouter,
} from "~/app/_components/shared/route-transition-link";
import { CareerCompanyFilter } from "./career-company-filter";
import { CareerLocationFilter } from "./career-location-filter";
import { exploreHref } from "./params";

const TYPING_DELAY_MS = 250;
const selectClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CareerExploreFilters({
  activeCount,
  cityLabel,
  clearHref,
  companies,
  filters,
  total,
}: {
  activeCount: number;
  cityLabel: string | null;
  /** Set when any search or filter is applied. */
  clearHref: string | undefined;
  companies: RouterOutputs["jobBoard"]["searchJobs"]["companies"];
  filters: ExploreFilters;
  total: number;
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

  function changeQuery(query: string) {
    const next = { ...draft, query, page: 1 };
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apply(next), TYPING_DELAY_MS);
  }

  // Wide screens show search and sort, then every filter, then the job count.
  return (
    <form
      role="search"
      aria-label="Jobs"
      onSubmit={(event) => {
        event.preventDefault();
        apply(draft);
      }}
    >
      <div className="grid grid-cols-1 gap-3 pb-3 lg:grid-cols-5 lg:pb-0">
        <div className="flex gap-2 lg:contents">
          <div className="relative min-w-0 flex-1 lg:order-first lg:col-span-3">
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
              onChange={(event) => changeQuery(event.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 lg:hidden"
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
            "gap-3 sm:grid-cols-2 lg:contents",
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
          <div className="min-w-0 space-y-2 lg:space-y-0">
            <Label htmlFor={`${id}-company`} className="lg:sr-only">
              Company
            </Label>
            <CareerCompanyFilter
              id={`${id}-company`}
              selected={companies}
              value={draft.companies}
              onChange={(next) => change({ companies: next })}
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
          <div className="min-w-0 space-y-2 lg:space-y-0">
            <Label htmlFor={`${id}-location`} className="lg:sr-only">
              Location
            </Label>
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
            label="Date posted"
            allLabel="Any date"
            options={JOB_BOARD.JOB_POSTED_WITHIN}
            getLabel={(period) => JOB_BOARD.JOB_POSTED_WITHIN_LABELS[period]}
            value={draft.postedWithin}
            onChange={(postedWithin) => change({ postedWithin })}
          />
        </div>
        <ResultsBar
          clearHref={clearHref}
          sort={draft.sort}
          total={total}
          onSort={(sort) => change({ sort })}
        />
      </div>
    </form>
  );
}

/** The job count, Clear filters when something is applied, and the sort. */
function ResultsBar({
  clearHref,
  onSort,
  sort,
  total,
}: {
  clearHref: string | undefined;
  onSort: (sort: JOB_BOARD.JobSort) => void;
  sort: JOB_BOARD.JobSort;
  total: number;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-x-3 lg:contents">
      <div className="flex min-h-11 shrink-0 items-center gap-1 lg:col-span-5 lg:-mt-3">
        <p role="status" className="text-sm text-muted-foreground">
          {total} open {total === 1 ? "job" : "jobs"}
        </p>
        {clearHref && (
          <Button asChild variant="ghost" className="min-h-11 px-3">
            <RouteTransitionLink href={clearHref} scroll={false}>
              Clear filters
            </RouteTransitionLink>
          </Button>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2 lg:order-first lg:col-span-2">
        <Label
          htmlFor={id}
          // Phones only have room for the box itself.
          className="sr-only text-sm font-normal text-muted-foreground sm:not-sr-only"
        >
          Sort
        </Label>
        <select
          id={id}
          className={cn(
            selectClass,
            "w-auto px-2 text-muted-foreground sm:px-3 lg:w-full",
          )}
          value={sort}
          onChange={(event) => {
            const next = JOB_BOARD.JOB_SORTS.find(
              (option) => option === event.target.value,
            );
            if (next) onSort(next);
          }}
        >
          {JOB_BOARD.JOB_SORTS.map((option) => (
            <option key={option} value={option}>
              {JOB_BOARD.JOB_SORT_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
    </div>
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
    <div className="min-w-0 space-y-2 lg:space-y-0">
      <Label htmlFor={id} className="lg:sr-only">
        {label}
      </Label>
      <select
        id={id}
        // Quiet until it is filtering something.
        className={cn(selectClass, !value && "text-muted-foreground")}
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
