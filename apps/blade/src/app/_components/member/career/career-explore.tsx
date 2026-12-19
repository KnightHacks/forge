import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";

import type { JobSummary } from "./job-display";
import type { ExploreFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { CareerExploreFilters } from "./career-explore-filters";
import { CareerPagination, careerPanel, careerTextLink } from "./career-shared";
import { jobDateLabel, jobLocationLabels } from "./job-display";
import { exploreHref, getExploreFilters } from "./params";

export function CareerExplore({
  filters,
  result,
}: {
  filters: ExploreFilters;
  result: RouterOutputs["jobBoard"]["searchJobs"];
}) {
  const { total } = result;
  const activeCount = [
    filters.track,
    filters.companyQuery,
    filters.category,
    filters.location,
    filters.postedWithin,
  ].filter(Boolean).length;
  const filtered = activeCount > 0 || filters.query !== undefined;

  let emptyMessage = "No open jobs yet. Check back soon.";
  if (total > 0) emptyMessage = "No jobs on this page.";
  else if (filters.postedWithin) {
    const period =
      JOB_BOARD.JOB_POSTED_WITHIN_LABELS[filters.postedWithin].toLowerCase();
    const jobs = activeCount > 1 || filters.query ? "matching jobs" : "jobs";
    emptyMessage = `No ${jobs} were posted by companies in the ${period}. Some jobs don't list a posted date.`;
  } else if (filtered) emptyMessage = "No open jobs match these filters.";

  return (
    <section aria-labelledby="explore-heading" className={careerPanel}>
      <h2 id="explore-heading" className="sr-only">
        Explore Jobs
      </h2>
      <CareerExploreFilters
        activeCount={activeCount}
        cityLabel={result.cityLabel}
        filters={filters}
      />
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-4 sm:px-6">
        <p role="status" className="text-sm text-muted-foreground">
          {total} open {total === 1 ? "job" : "jobs"}
        </p>
        {filtered && (
          <Button asChild variant="ghost" className="-mr-4 min-h-11">
            <RouteTransitionLink
              href={exploreHref({
                ...getExploreFilters({}),
                sort: filters.sort,
              })}
              scroll={false}
            >
              Clear filters
            </RouteTransitionLink>
          </Button>
        )}
      </div>
      {result.jobs.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {result.jobs.map((job) => (
            <JobRow key={job.id} filters={filters} job={job} />
          ))}
        </ul>
      )}
      <CareerPagination
        label="Explore Jobs pages"
        page={result.page}
        pages={Math.max(1, Math.ceil(total / result.limit))}
        getHref={(page) => exploreHref({ ...filters, page })}
      />
    </section>
  );
}

function JobRow({
  filters,
  job,
}: {
  filters: ExploreFilters;
  job: JobSummary;
}) {
  const [location = "Location not listed", ...others] = jobLocationLabels(
    job.locations,
    filters.location,
  );
  const date = jobDateLabel(job, filters);
  return (
    <li className="sm:pointer-coarse:py-5 relative grid gap-x-4 gap-y-1 px-4 py-3 hover:bg-background/60 sm:grid-cols-[minmax(0,1fr)_11rem_10rem] sm:items-center sm:px-6">
      <div className="min-w-0">
        {/* The title's link covers the row; the company link sits above it. */}
        <RouteTransitionLink
          href={exploreHref(filters, { jobId: job.id })}
          className="break-words font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        >
          {job.title}
        </RouteTransitionLink>
        <p className="break-words text-sm text-muted-foreground">
          <RouteTransitionLink
            href={exploreHref(filters, { companyKey: job.companyKey })}
            className={cn(
              careerTextLink,
              // Reaches down, not up, so it doesn't cover the job title.
              "pointer-coarse:before:-bottom-5 pointer-coarse:before:-top-1 z-10 text-foreground/90",
            )}
          >
            {job.companyLabel}
          </RouteTransitionLink>{" "}
          · {JOB_BOARD.JOB_TRACK_LABELS[job.track]}
        </p>
      </div>
      <p className="min-w-0 break-words text-sm text-muted-foreground">
        {location}
        {others.length > 0 && ` +${others.length} more`}
        <span className="sm:hidden"> · {date}</span>
      </p>
      <p className="hidden text-right text-sm text-muted-foreground sm:block">
        {date}
      </p>
    </li>
  );
}
