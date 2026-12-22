"use client";

import { useId } from "react";
import { Search } from "lucide-react";

import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";

import type { CompanyFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { careerSelect } from "./career-shared";
import { companiesHref, getCompanyFilters } from "./params";
import { useUrlFilters } from "./use-url-filters";

export function CareerCompanySearch({
  filters,
  total,
}: {
  filters: CompanyFilters;
  total: number;
}) {
  const id = useId();
  const { applyNow, change, changeQuery, draft } = useUrlFilters(
    filters,
    companiesHref,
  );

  return (
    <form
      role="search"
      aria-label="Companies"
      onSubmit={(event) => {
        event.preventDefault();
        applyNow();
      }}
    >
      {/* Phones put the sort beside the count, as Explore Jobs does. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 pb-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:pb-0">
        <div className="relative col-span-2 mb-3 sm:col-span-1 sm:mb-0">
          <Label htmlFor={`${id}-query`} className="sr-only">
            Search companies
          </Label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={`${id}-query`}
            className="min-h-11 pl-9"
            placeholder="Company name"
            maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
            value={draft.query ?? ""}
            onChange={(event) => changeQuery(event.target.value)}
          />
        </div>
        <div className="order-last flex min-w-0 items-center gap-2 justify-self-end sm:order-none">
          <Label
            htmlFor={`${id}-sort`}
            className="sr-only text-sm font-normal text-muted-foreground sm:not-sr-only"
          >
            Sort
          </Label>
          <select
            id={`${id}-sort`}
            className={cn(careerSelect, "px-2 text-muted-foreground sm:px-3")}
            value={draft.sort}
            onChange={(event) => {
              const sort = JOB_BOARD.COMPANY_SORTS.find(
                (option) => option === event.target.value,
              );
              if (sort) change({ sort });
            }}
          >
            {JOB_BOARD.COMPANY_SORTS.map((option) => (
              <option key={option} value={option}>
                {JOB_BOARD.COMPANY_SORT_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-h-11 items-center gap-1 sm:col-span-2">
          <p role="status" className="text-sm text-muted-foreground">
            {total} {total === 1 ? "company" : "companies"}
          </p>
          {filters.query && (
            <Button asChild variant="ghost" className="min-h-11 px-3">
              <RouteTransitionLink
                href={companiesHref({
                  ...getCompanyFilters({}),
                  sort: filters.sort,
                })}
                scroll={false}
              >
                Clear<span className="sr-only"> search</span>
              </RouteTransitionLink>
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
