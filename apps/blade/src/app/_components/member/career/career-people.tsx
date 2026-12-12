"use client";

import type { FormEvent } from "react";
import { useId, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";
import { applicationStageSchema } from "@forge/validators";

import type { getPeopleFilters } from "./params";
import {
  RouteTransitionLink,
  useNavigationRouter,
} from "~/app/_components/shared/route-transition-link";
import { peopleHref } from "./params";

type PeopleFilters = ReturnType<typeof getPeopleFilters>;
type PeopleResult = RouterOutputs["jobBoard"]["listPeopleInProcess"];

export function CareerPeople({
  filters,
  result,
}: {
  filters: PeopleFilters;
  result: PeopleResult;
}) {
  const router = useNavigationRouter();
  const id = useId();
  const pages = Math.max(1, Math.ceil(result.total / result.limit));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersToggle = useRef<HTMLButtonElement>(null);
  const activeFilterCount = [
    filters.companyQuery,
    filters.role,
    filters.stage,
  ].filter(Boolean).length;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const company = form.get("company");
    const role = form.get("role");
    const stage = applicationStageSchema.safeParse(form.get("stage"));
    if (filtersOpen) filtersToggle.current?.focus();
    setFiltersOpen(false);
    router.push(
      peopleHref({
        ...filters,
        companyQuery: typeof company === "string" ? company.trim() : undefined,
        role: typeof role === "string" ? role.trim() : undefined,
        stage: stage.success ? stage.data : undefined,
        page: 1,
      }),
      { scroll: false },
    );
  }

  return (
    <section
      aria-labelledby="people-heading"
      className="overflow-hidden rounded-lg border border-border bg-card shadow-xl shadow-black/20"
    >
      <div className="border-b border-border">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:pb-1">
          <h2 id="people-heading" className="sr-only">
            People in Process
          </h2>
          <p className="text-sm text-muted-foreground">
            {result.total}{" "}
            {result.total === 1 ? "shared application" : "shared applications"}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {activeFilterCount > 0 && (
              <Button asChild variant="ghost" className="min-h-11">
                <RouteTransitionLink
                  href="/member/career?tab=people"
                  scroll={false}
                >
                  Clear filters
                </RouteTransitionLink>
              </Button>
            )}
            <Button
              variant="outline"
              className="min-h-11 lg:hidden"
              type="button"
              ref={filtersToggle}
              aria-controls={`${id}-filters`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              <ChevronDown
                className={cn("size-4", filtersOpen && "rotate-180")}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>
        <form
          key={JSON.stringify(filters)}
          id={`${id}-filters`}
          className={cn(
            "gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]",
            filtersOpen ? "grid" : "hidden",
          )}
          onSubmit={applyFilters}
        >
          <div className="space-y-2">
            <Label htmlFor={`${id}-company`}>Company</Label>
            <Input
              id={`${id}-company`}
              name="company"
              className="min-h-11"
              defaultValue={filters.companyQuery}
              placeholder="Company name or part of it"
              maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-role`}>Role</Label>
            <Input
              id={`${id}-role`}
              name="role"
              className="min-h-11"
              defaultValue={filters.role}
              maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-stage`}>Stage</Label>
            <select
              id={`${id}-stage`}
              name="stage"
              defaultValue={filters.stage ?? ""}
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All stages</option>
              {JOB_BOARD.APPLICATION_STAGES.filter(
                (stage) => stage !== "saved",
              ).map((stage) => (
                <option key={stage} value={stage}>
                  {JOB_BOARD.APPLICATION_STAGE_LABELS[stage]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button type="submit" variant="secondary" className="min-h-11">
              Apply filters
            </Button>
          </div>
        </form>
      </div>

      {result.people.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          {activeFilterCount > 0
            ? "No shared applications match these filters."
            : "No shared applications on this page."}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {result.people.map((person) => (
            <SharedApplicationRow key={person.applicationId} person={person} />
          ))}
        </ul>
      )}

      {(pages > 1 || result.page > 1) && (
        <nav
          aria-label="People in Process pages"
          className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-6"
        >
          {result.page > 1 && (
            <Button asChild variant="outline" className="min-h-11">
              <RouteTransitionLink
                href={peopleHref({
                  ...filters,
                  page: Math.min(pages, result.page - 1),
                })}
              >
                Previous
              </RouteTransitionLink>
            </Button>
          )}
          {result.page <= pages && (
            <span className="px-1">
              Page {result.page} of {pages}
            </span>
          )}
          {result.page < pages && (
            <Button asChild variant="outline" className="min-h-11">
              <RouteTransitionLink
                href={peopleHref({ ...filters, page: result.page + 1 })}
              >
                Next
              </RouteTransitionLink>
            </Button>
          )}
        </nav>
      )}
    </section>
  );
}

function SharedApplicationRow({
  person,
}: {
  person: PeopleResult["people"][number];
}) {
  return (
    <li className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.85fr)] sm:px-6">
      <div className="min-w-0 break-words">
        <p className="font-medium">
          {person.firstName} {person.lastName}
        </p>
        {person.discordUser && (
          <p className="text-sm text-muted-foreground">
            Discord · {person.discordUser}
          </p>
        )}
      </div>
      <div className="min-w-0 break-words">
        <p className="text-sm font-medium">{person.jobTitle}</p>
        <p className="text-sm text-muted-foreground">{person.companyLabel}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="text-sm" variant="secondary">
          {JOB_BOARD.APPLICATION_STAGE_LABELS[person.stage]}
        </Badge>
        {person.round !== null && (
          <span className="text-sm text-muted-foreground">
            Round {person.round}
          </span>
        )}
      </div>
    </li>
  );
}
