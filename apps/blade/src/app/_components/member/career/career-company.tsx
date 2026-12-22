import { ExternalLink } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";

import type { ExploreFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { BackToJobs, CompanyMark } from "./career-shared";
import { jobLocationLabels, postedLabel } from "./job-display";
import { exploreHref } from "./params";

type CompanyResult = RouterOutputs["jobBoard"]["getCompany"];

export function CareerCompany({
  filters,
  result: { companyLabel, listings },
}: {
  filters: ExploreFilters;
  result: CompanyResult;
}) {
  const open = listings.filter((listing) => listing.active).length;
  const shared = listings.reduce(
    (sum, listing) => sum + listing.peopleInProcess.length,
    0,
  );
  const groups = JOB_BOARD.JOB_CATEGORIES.map((category) => ({
    category,
    // A job that hasn't been classified yet still needs a group to show in.
    listings: listings.filter(
      (listing) => (listing.category ?? "other") === category,
    ),
  })).filter((group) => group.listings.length > 0);

  return (
    <section aria-labelledby="company-title">
      <BackToJobs href={exploreHref(filters)} />
      <div className="flex items-center gap-4 py-3">
        <CompanyMark name={companyLabel} className="size-14 text-2xl" />
        <div className="min-w-0 space-y-1">
          <h2
            id="company-title"
            className="break-words text-2xl font-semibold leading-tight sm:text-3xl"
          >
            {companyLabel}
          </h2>
          <p className="text-sm text-muted-foreground">
            {open} open {open === 1 ? "job" : "jobs"} · {shared} shared{" "}
            {shared === 1 ? "application" : "applications"}
          </p>
        </div>
      </div>
      <div>
        {groups.map((group) => (
          <section
            key={group.category}
            aria-labelledby={`company-${group.category}`}
          >
            <h3
              id={`company-${group.category}`}
              className="mb-3 mt-6 flex items-center gap-2 text-lg font-semibold"
            >
              {JOB_BOARD.JOB_CATEGORY_DEFINITIONS[group.category].label}
              <span className="rounded-full bg-secondary px-2 text-xs font-medium text-muted-foreground">
                {group.listings.length}
              </span>
            </h3>
            <ul className="space-y-2.5">
              {group.listings.map((listing) => (
                <CompanyListing
                  key={listing.id}
                  href={exploreHref(filters, { jobId: listing.id })}
                  listing={listing}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function CompanyListing({
  href,
  listing,
}: {
  href: string;
  listing: CompanyResult["listings"][number];
}) {
  const details = [
    JOB_BOARD.JOB_TRACK_LABELS[listing.track],
    jobLocationLabels(listing.locations).join(" · ") || "Location not listed",
    listing.workArrangement &&
      JOB_BOARD.JOB_WORK_ARRANGEMENT_LABELS[listing.workArrangement],
  ].filter(Boolean);
  return (
    <li
      className={cn(
        "relative rounded-lg border border-border bg-card px-4 py-3.5 transition-colors hover:border-primary/60 sm:px-5",
        !listing.active && "opacity-60",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 break-words">
          {/* The title's link covers the tile; Apply and names sit above it. */}
          <RouteTransitionLink
            href={href}
            className="text-base font-semibold after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {listing.title}
          </RouteTransitionLink>
          <p className="text-sm text-muted-foreground">{details.join(" · ")}</p>
          {listing.compensation && (
            <p className="text-sm text-emerald-700 dark:text-emerald-300">
              {listing.compensation}
            </p>
          )}
        </div>
        {listing.active ? (
          <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-start">
            <span className="text-sm text-muted-foreground">
              {postedLabel(listing)}
            </span>
            {/* Outlined so a page of them does not outshine the titles. */}
            <Button
              asChild
              variant="outline"
              className="relative z-10 min-h-11"
            >
              <a
                href={listing.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Apply
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">
                  to {listing.title} (opens in a new tab)
                </span>
              </a>
            </Button>
          </div>
        ) : (
          <Badge variant="outline" className="self-start text-sm">
            Closed
          </Badge>
        )}
      </div>
      {listing.peopleInProcess.length > 0 && (
        <ul
          aria-label={`Members in process for ${listing.title}`}
          className="relative z-10 mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-white/10 pt-3 text-sm"
        >
          {listing.peopleInProcess.map((person) => (
            <li
              key={person.applicationId}
              className="flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              <span className="font-medium">
                {person.firstName} {person.lastName}
              </span>
              {person.discordUser && (
                <span className="text-muted-foreground">
                  {person.discordUser}
                </span>
              )}
              <Badge variant="secondary">
                {JOB_BOARD.APPLICATION_STAGE_LABELS[person.stage]}
                {person.round !== null && ` · Round ${person.round}`}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
