import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Fragment } from "react";
import {
  BriefcaseBusiness,
  CalendarDays,
  CircleDollarSign,
  ExternalLink,
  MapPin,
} from "lucide-react";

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
  careerTextLink,
  CompanyMark,
  ListingApplicants,
} from "./career-shared";
import { CareerTrackJob } from "./career-track-job";
import {
  jobDescriptionText,
  jobLocationLabels,
  postedLabel,
} from "./job-display";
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
    <section aria-labelledby="job-title">
      <BackToJobs href={exploreHref(filters)} />
      <div className="space-y-5 border-b border-border pb-6 pt-3">
        <div className="flex items-start gap-4">
          <CompanyMark name={job.companyLabel} className="size-14 text-2xl" />
          <div className="min-w-0 space-y-1">
            <h2
              id="job-title"
              className="break-words text-2xl font-semibold leading-tight sm:text-3xl"
            >
              {job.title}
            </h2>
            <p className="break-words text-muted-foreground">
              <RouteTransitionLink
                href={exploreHref(filters, { companyKey: job.companyKey })}
                className={cn(
                  careerTextLink,
                  "text-lg font-medium text-foreground",
                )}
              >
                {job.companyLabel}
              </RouteTransitionLink>
            </p>
          </div>
        </div>
        <JobFacts job={job} />
        <div className="flex flex-wrap gap-2 *:flex-1 sm:*:flex-none">
          {job.active && (
            <Button asChild className="min-h-11 sm:px-8">
              <a href={job.applyUrl} target="_blank" rel="noopener noreferrer">
                Apply
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
          )}
          <CareerTrackJob
            key={job.id}
            application={myApplication}
            jobId={job.id}
          />
        </div>
      </div>

      <div className="space-y-8 pt-6">
        {description && (
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">About this job</h3>
            <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
              <CareerJobDescription key={job.id} text={description} />
            </div>
          </div>
        )}
        <div className="space-y-3">
          <h3 className="text-lg font-semibold">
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
        <p className="text-sm text-muted-foreground">
          Added to Blade {formatClubDate(job.firstSeenAt)}
          {job.sources.length > 0 && " from "}
          {job.sources.map((source, index) => (
            <Fragment key={`${source.provider}-${index}`}>
              {index > 0 && ", "}
              <SourceName source={source} />
            </Fragment>
          ))}
        </p>
      </div>
    </section>
  );
}

/** What decides whether a job is worth reading, in one glance. */
function JobFacts({ job }: { job: JobResult["job"] }) {
  const locations =
    jobLocationLabels(job.locations).join(" · ") || "Location not listed";
  const setup =
    job.workArrangement &&
    JOB_BOARD.JOB_WORK_ARRANGEMENT_LABELS[job.workArrangement];
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <Fact icon={BriefcaseBusiness}>
        {JOB_BOARD.JOB_TRACK_LABELS[job.track]}
      </Fact>
      <Fact icon={MapPin}>
        {locations}
        {setup && ` (${setup})`}
      </Fact>
      {job.compensation && (
        <Fact icon={CircleDollarSign}>{job.compensation}</Fact>
      )}
      <Fact icon={CalendarDays}>{postedLabel(job)}</Fact>
      {!job.active && (
        <li>
          <Badge variant="outline" className="text-sm">
            Closed
          </Badge>
        </li>
      )}
    </ul>
  );
}

function Fact({
  children,
  icon: Icon,
}: {
  children: ReactNode;
  icon: LucideIcon;
}) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Icon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <span className="min-w-0 break-words">{children}</span>
    </li>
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
