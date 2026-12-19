import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";

import type { ExploreFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { formatClubDate } from "~/lib/dates";
import { CareerJobDescription } from "./career-job-description";
import {
  BackToJobs,
  careerPanel,
  careerTextLink,
  ListingApplicants,
} from "./career-shared";
import { CareerTrackJob } from "./career-track-job";
import { jobDescriptionText, jobLocationLabels } from "./job-display";
import { exploreHref } from "./params";

type JobResult = RouterOutputs["jobBoard"]["getJob"];

export function CareerJob({
  filters,
  result: { job, myApplication, peopleInProcess },
}: {
  filters: ExploreFilters;
  result: JobResult;
}) {
  const description = job.description && jobDescriptionText(job.description);
  return (
    <section aria-labelledby="job-title" className={careerPanel}>
      <BackToJobs href={exploreHref(filters)} />
      <div className="flex flex-col gap-4 border-b border-border px-4 py-5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="min-w-0 space-y-1">
          <h2 id="job-title" className="break-words text-2xl font-semibold">
            {job.title}
          </h2>
          <p className="break-words text-muted-foreground">
            <RouteTransitionLink
              href={exploreHref(filters, { companyKey: job.companyKey })}
              className={cn(careerTextLink, "font-medium text-foreground")}
            >
              {job.companyLabel}
            </RouteTransitionLink>{" "}
            · {JOB_BOARD.JOB_TRACK_LABELS[job.track]}
          </p>
          {!job.active && (
            <Badge variant="outline" className="text-sm">
              Closed
            </Badge>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 *:flex-1 sm:*:flex-none">
          <CareerTrackJob
            key={job.id}
            application={myApplication}
            jobId={job.id}
          />
          {job.active && (
            <Button asChild className="min-h-11">
              <a href={job.applyUrl} target="_blank" rel="noopener noreferrer">
                Apply
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
          )}
        </div>
      </div>

      <JobFacts job={job} />

      <div className="space-y-3 border-b border-border px-4 py-5 last:border-b-0 sm:px-6">
        <h3 className="font-semibold">
          Members in process
          {peopleInProcess.length > 0 && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {peopleInProcess.length}
            </span>
          )}
        </h3>
        {peopleInProcess.length > 0 ? (
          <ListingApplicants people={peopleInProcess} />
        ) : (
          <p className="text-sm text-muted-foreground">
            No one has shared progress for this job yet.
          </p>
        )}
      </div>

      {description && (
        <div className="space-y-3 px-4 py-5 sm:px-6">
          <h3 className="font-semibold">Description</h3>
          <CareerJobDescription key={job.id} text={description} />
        </div>
      )}
    </section>
  );
}

function JobFacts({ job }: { job: JobResult["job"] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 border-b border-border px-4 py-4 sm:grid-cols-3 sm:px-6">
      <Fact label="Location">
        {jobLocationLabels(job.locations).join(" · ") || "Not listed"}
      </Fact>
      {job.workArrangement && (
        <Fact label="Work setup">
          {JOB_BOARD.JOB_WORK_ARRANGEMENT_LABELS[job.workArrangement]}
        </Fact>
      )}
      {job.compensation && <Fact label="Pay">{job.compensation}</Fact>}
      {job.category && (
        <Fact label="Category">
          {JOB_BOARD.JOB_CATEGORY_DEFINITIONS[job.category].label}
        </Fact>
      )}
      <Fact label="Posted by company">
        {formatClubDate(job.postedAt, "Not listed")}
      </Fact>
      <Fact label="Added to Blade">{formatClubDate(job.firstSeenAt)}</Fact>
      {job.sources.length > 0 && (
        <Fact label={job.sources.length === 1 ? "Source" : "Sources"}>
          {job.sources.map((source, index) => (
            <span
              key={`${source.provider}-${index}`}
              className="pointer-coarse:not-first:mt-6 block"
            >
              <SourceName source={source} />
            </span>
          ))}
        </Fact>
      )}
    </dl>
  );
}

function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

function SourceName({
  source: { label, sourceUrl },
}: {
  source: JobResult["job"]["sources"][number];
}) {
  // Unlike the apply link, nothing upstream checks what kind of URL this is.
  if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) return label;
  return (
    <a
      href={sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={careerTextLink}
    >
      {label}
      <ExternalLink className="ml-1 inline size-3.5" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
