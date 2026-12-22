import type { ReactNode } from "react";
import Image from "next/image";

import { cn } from "@forge/ui";

const outlineWidths = ["w-1/2", "w-2/5", "w-3/5", "w-1/2"];

/** What an Explore tab shows until the first jobs are imported. */
export function CareerComingSoon({
  children,
  title,
  twoColumns = false,
}: {
  children: ReactNode;
  title: string;
  /** Matches the company list, whose tiles sit side by side with two lines. */
  twoColumns?: boolean;
}) {
  return (
    <section aria-labelledby="coming-soon-heading">
      <div className="flex gap-3 rounded-lg border border-border bg-card px-4 py-4 sm:gap-4 sm:px-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-background">
          <Image src="/knight-hacks-logo.svg" alt="" width={24} height={24} />
        </span>
        <div className="min-w-0">
          <h2 id="coming-soon-heading" className="font-semibold leading-5">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{children}</p>
        </div>
      </div>
      {/* Outlines of the tiles to come. They stay still so the page doesn't
          look like it is loading. */}
      <div
        aria-hidden="true"
        className={cn(
          "mt-2.5 grid gap-2.5 [mask-image:linear-gradient(to_bottom,black,transparent)]",
          twoColumns && "sm:grid-cols-2",
        )}
      >
        {(twoColumns
          ? [...outlineWidths, ...outlineWidths]
          : outlineWidths
        ).map((width, index) => (
          <div
            key={index}
            className={cn(
              "flex gap-3 rounded-lg border border-dashed border-border px-4 py-3",
              !twoColumns && "sm:gap-4 sm:px-5",
            )}
          >
            <span className="size-10 shrink-0 rounded-lg border border-dashed border-border" />
            <div className="flex-1 space-y-2.5 py-1">
              {!twoColumns && (
                <div className="h-2.5 w-1/4 rounded-full bg-muted" />
              )}
              <div className={cn("h-2.5 rounded-full bg-muted/70", width)} />
              <div className="h-2.5 w-1/3 rounded-full bg-muted/40" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
