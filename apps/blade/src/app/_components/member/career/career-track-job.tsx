"use client";

import { useRef } from "react";
import { Bookmark } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { Button } from "@forge/ui/button";

import {
  RouteTransitionLink,
  useNavigationRouter,
} from "~/app/_components/shared/route-transition-link";
import { useSaveListing } from "./use-application-mutations";

/** Saves a job, or links to the member's existing application for it. */
export function CareerTrackJob({
  application,
  jobId,
}: {
  application: RouterOutputs["jobBoard"]["getJob"]["myApplication"];
  jobId: string;
}) {
  const router = useNavigationRouter();
  const moveFocus = useRef(false);
  function refreshApplication() {
    moveFocus.current = true;
    router.refresh();
  }
  const save = useSaveListing(refreshApplication);

  if (application) {
    return (
      <Button asChild variant="outline" className="min-h-11">
        <RouteTransitionLink
          href={`/member/career?tab=applications&selected=${application.id}`}
          ref={(link) => {
            // Saving replaces the focused button with this link.
            if (link && moveFocus.current) link.focus({ preventScroll: true });
            moveFocus.current = false;
          }}
        >
          <Bookmark className="size-4 fill-current" aria-hidden="true" />
          {JOB_BOARD.APPLICATION_STAGE_LABELS[application.stage]} · Edit
        </RouteTransitionLink>
      </Button>
    );
  }
  return (
    <Button
      variant="outline"
      className="min-h-11"
      disabled={save.isPending || save.isSuccess}
      onClick={() =>
        save.mutate(
          { jobId },
          {
            onError(error) {
              // Another tab may have saved this job since the page loaded.
              if (error.data?.code === "CONFLICT") refreshApplication();
            },
          },
        )
      }
    >
      <Bookmark className="size-4" aria-hidden="true" />
      Save
    </Button>
  );
}
