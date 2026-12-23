import type { CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";

import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";

type SharedApplication =
  RouterOutputs["jobBoard"]["getJob"]["peopleInProcess"][number];

export const careerPanel =
  "overflow-hidden rounded-lg border border-border bg-card shadow-xl shadow-black/20";

export const careerSelect =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** On touch screens an invisible area around the text makes it 44px tall. */
export const careerTextLink =
  "relative inline-block max-w-full pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-3 pointer-coarse:before:min-w-11 rounded-sm underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * A letter badge that tells companies apart at a glance. Jobs carry no logo, so
 * the hue comes from the name and stays the same everywhere the company shows.
 */
export function CompanyMark({
  className,
  name,
}: {
  className?: string;
  name: string;
}) {
  let hue = 0;
  for (const char of name) hue = (hue * 31 + char.charCodeAt(0)) % 360;
  const letter = /[a-z0-9]/i.exec(name.replace(/^the\s+/i, ""))?.[0] ?? "?";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-lg border text-base font-semibold uppercase",
        "border-[hsl(var(--mark-hue)_40%_80%)] bg-[hsl(var(--mark-hue)_60%_93%)] text-[hsl(var(--mark-hue)_45%_30%)]",
        "dark:border-[hsl(var(--mark-hue)_30%_30%)] dark:bg-[hsl(var(--mark-hue)_35%_22%)] dark:text-[hsl(var(--mark-hue)_70%_82%)]",
        className,
      )}
      style={{ "--mark-hue": hue } as CSSProperties}
    >
      {letter}
    </span>
  );
}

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
    <ul className="space-y-2.5">
      {people.map((person) => (
        <li
          key={person.applicationId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-4 py-3"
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

/** Where a job or company was opened from. */
export interface BackTarget {
  href: string;
  label: string;
}

export function BackLink({ href, label }: BackTarget) {
  return (
    // Links take their parent's color (globals.css), so it is set here.
    <div className="-ml-3 text-muted-foreground">
      <Button asChild variant="ghost" className="min-h-11 px-3">
        <RouteTransitionLink href={href}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {label}
        </RouteTransitionLink>
      </Button>
    </div>
  );
}

export function CareerUnavailable({
  back,
  message,
}: {
  back: BackTarget;
  message: string;
}) {
  return (
    <section aria-label="Not available" className="space-y-3">
      <BackLink {...back} />
      <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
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
