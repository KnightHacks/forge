import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Badge } from "@forge/ui/badge";

import type { ExploreFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import {
  BackToJobs,
  careerPanel,
  careerTextLink,
  ListingApplicants,
} from "./career-shared";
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
    <section aria-labelledby="company-title" className={careerPanel}>
      <BackToJobs href={exploreHref(filters)} />
      <div className="space-y-1 border-b border-border px-4 py-5 sm:px-6">
        <h2 id="company-title" className="break-words text-2xl font-semibold">
          {companyLabel}
        </h2>
        <p className="text-sm text-muted-foreground">
          {open} open {open === 1 ? "job" : "jobs"} · {shared} shared{" "}
          {shared === 1 ? "application" : "applications"}
        </p>
      </div>
      {groups.map((group) => (
        <div
          key={group.category}
          className="border-b border-border last:border-b-0"
        >
          <h3 className="border-b border-border bg-background/60 px-4 py-2.5 text-sm font-medium text-muted-foreground sm:px-6">
            {JOB_BOARD.JOB_CATEGORY_DEFINITIONS[group.category].label}
          </h3>
          <ul className="divide-y divide-border">
            {group.listings.map((listing) => (
              <CompanyListing
                key={listing.id}
                href={exploreHref(filters, { jobId: listing.id })}
                listing={listing}
              />
            ))}
          </ul>
        </div>
      ))}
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
  const locations =
    jobLocationLabels(listing.locations).join(" · ") || "Location not listed";
  return (
    <li className="space-y-3 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 break-words">
          <RouteTransitionLink
            href={href}
            className={cn(careerTextLink, "font-medium")}
          >
            {listing.title}
          </RouteTransitionLink>
          <p className="text-sm text-muted-foreground">
            {JOB_BOARD.JOB_TRACK_LABELS[listing.track]} · {locations}
          </p>
        </div>
        {listing.active ? (
          <p className="text-sm text-muted-foreground">
            {postedLabel(listing)}
          </p>
        ) : (
          <Badge variant="outline" className="text-sm">
            Closed
          </Badge>
        )}
      </div>
      {listing.peopleInProcess.length > 0 && (
        <ListingApplicants people={listing.peopleInProcess} />
      )}
    </li>
  );
}
