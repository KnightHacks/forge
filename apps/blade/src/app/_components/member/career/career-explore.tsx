import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";

import type { JobSummary } from "./job-display";
import type { ExploreFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { CareerComingSoon } from "./career-coming-soon";
import { CareerExploreFilters } from "./career-explore-filters";
import { CareerPagination, careerTextLink, CompanyMark } from "./career-shared";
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
    filters.companies.length > 0,
    filters.category,
    filters.location,
    filters.postedWithin,
  ].filter(Boolean).length;
  const filtered = activeCount > 0 || filters.query !== undefined;

  // With nothing to search, the filters would only lead to more empty lists.
  if (total === 0 && !filtered) {
    return (
      <CareerComingSoon title="Jobs are on the way">
        We&apos;re still setting up the job feed, so there&apos;s nothing to
        browse yet. Check back later.
      </CareerComingSoon>
    );
  }

  let emptyMessage = "No open jobs match these filters.";
  if (total > 0) emptyMessage = "No jobs on this page.";
  else if (filters.postedWithin) {
    const period =
      JOB_BOARD.JOB_POSTED_WITHIN_LABELS[filters.postedWithin].toLowerCase();
    const jobs = activeCount > 1 || filters.query ? "matching jobs" : "jobs";
    emptyMessage = `No ${jobs} were posted by companies in the ${period}. Some jobs don't list a posted date.`;
  }

  return (
    <section aria-labelledby="explore-heading">
      <h2 id="explore-heading" className="sr-only">
        Explore Jobs
      </h2>
      <CareerExploreFilters
        activeCount={activeCount}
        cityLabel={result.cityLabel}
        clearHref={
          filtered
            ? exploreHref({ ...getExploreFilters({}), sort: filters.sort })
            : undefined
        }
        companies={result.companies}
        filters={filters}
        total={total}
      />
      {result.jobs.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <ul className="space-y-2.5">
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
    <li className="relative flex gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary/60 sm:gap-4 sm:px-5">
      <CompanyMark name={job.companyLabel} />
      {/* The company leads so members can tell employers apart while scanning.
          Its link sits above the title's, which covers the tile. */}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <RouteTransitionLink
            href={exploreHref(filters, { companyKey: job.companyKey })}
            className={cn(
              careerTextLink,
              // Reaches up, not down, so it doesn't cover the job title.
              "pointer-coarse:before:-bottom-1 pointer-coarse:before:-top-5 z-10 break-words font-semibold leading-5 no-underline hover:underline",
            )}
          >
            {job.companyLabel}
          </RouteTransitionLink>
          <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">
            {date}
          </span>
        </div>
        <RouteTransitionLink
          href={exploreHref(filters, { jobId: job.id })}
          className="block break-words text-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {job.title}
        </RouteTransitionLink>
        <p className="break-words text-sm text-muted-foreground">
          {JOB_BOARD.JOB_TRACK_LABELS[job.track]} · {location}
          {others.length > 0 && ` +${others.length} more`}
        </p>
      </div>
    </li>
  );
}
