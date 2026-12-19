import { ArrowLeft } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";

import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";

type SharedApplication =
  RouterOutputs["jobBoard"]["getJob"]["peopleInProcess"][number];

export const careerPanel =
  "overflow-hidden rounded-lg border border-border bg-card shadow-xl shadow-black/20";

/** On touch screens an invisible area around the text makes it 44px tall. */
export const careerTextLink =
  "relative inline-block max-w-full pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-3 pointer-coarse:before:min-w-11 rounded-sm underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ApplicationProgress({
  round,
  stage,
}: Pick<SharedApplication, "round" | "stage">) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge className="text-sm" variant="secondary">
        {JOB_BOARD.APPLICATION_STAGE_LABELS[stage]}
      </Badge>
      {round !== null && (
        <span className="text-sm text-muted-foreground">Round {round}</span>
      )}
    </div>
  );
}

/** Members sharing progress on one listing, which the surrounding view names. */
export function ListingApplicants({ people }: { people: SharedApplication[] }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-background/60">
      {people.map((person) => (
        <li
          key={person.applicationId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5"
        >
          <div className="min-w-0 break-words text-sm">
            <p className="font-medium">
              {person.firstName} {person.lastName}
            </p>
            {person.discordUser && (
              <p className="text-muted-foreground">
                Discord · {person.discordUser}
              </p>
            )}
          </div>
          <ApplicationProgress round={person.round} stage={person.stage} />
        </li>
      ))}
    </ul>
  );
}

export function BackToJobs({ href }: { href: string }) {
  return (
    <div className="border-b border-border bg-background/60 px-1 py-1 sm:px-3">
      <Button
        asChild
        variant="ghost"
        className="min-h-11 px-3 text-muted-foreground"
      >
        <RouteTransitionLink href={href}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to jobs
        </RouteTransitionLink>
      </Button>
    </div>
  );
}

export function CareerUnavailable({
  backHref,
  message,
}: {
  backHref: string;
  message: string;
}) {
  return (
    <section aria-label="Not available" className={careerPanel}>
      <BackToJobs href={backHref} />
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">
        {message}
      </p>
    </section>
  );
}

export function CareerPagination({
  getHref,
  label,
  page,
  pages,
}: {
  getHref: (page: number) => string;
  label: string;
  page: number;
  pages: number;
}) {
  if (pages <= 1 && page <= 1) return null;
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-6"
    >
      {page > 1 && (
        <Button asChild variant="outline" className="min-h-11">
          <RouteTransitionLink href={getHref(Math.min(pages, page - 1))}>
            Previous
          </RouteTransitionLink>
        </Button>
      )}
      {page <= pages && (
        <span className="px-1">
          Page {page} of {pages}
        </span>
      )}
      {page < pages && (
        <Button asChild variant="outline" className="min-h-11">
          <RouteTransitionLink href={getHref(page + 1)}>
            Next
          </RouteTransitionLink>
        </Button>
      )}
    </nav>
  );
}
