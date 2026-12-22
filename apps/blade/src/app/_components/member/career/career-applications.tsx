"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bookmark, Plus } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { Badge } from "@forge/ui/badge";
import { Button } from "@forge/ui/button";

import type { ApplicationDialogActions } from "./career-application-dialog";
import type { DialogResult } from "./use-application-mutations";
import {
  ApplicationDialog,
  SaveListingDialog,
} from "./career-application-dialog";

export type CareerApplication =
  RouterOutputs["jobBoard"]["listMyApplications"][number];

export function CareerApplications({
  applications,
}: {
  applications: CareerApplication[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("selected");
  const application = applications.find((row) => row.id === selected);
  const unavailable = selected && selected !== "new" && !application;
  const addButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const refreshAfterClose = useRef(false);
  const [refreshing, startTransition] = useTransition();

  function select(id: string | null) {
    const url = new URL(window.location.href);
    const entry: unknown = window.history.state;
    if (id) {
      // Closing the next dialog returns here. A stale ID would block the refresh.
      if (unavailable) {
        url.searchParams.delete("selected");
        window.history.replaceState(null, "", url);
      }
      url.searchParams.set("selected", id);
      window.history.pushState({ careerDialog: id }, "", url);
    } else if (
      selected &&
      entry &&
      typeof entry === "object" &&
      "careerDialog" in entry &&
      entry.careerDialog === selected
    ) {
      window.history.back();
    } else {
      // A direct link has no tracker entry to return to.
      url.searchParams.delete("selected");
      window.history.replaceState(null, "", url);
    }
  }

  function onResult(result: DialogResult) {
    // Back can close the originating dialog before the mutation finishes.
    // A late response must never navigate away from a newer draft.
    if (
      result === "closed" ||
      new URL(window.location.href).searchParams.get("selected") !== selected
    ) {
      startTransition(() => router.refresh());
      return;
    }
    refreshAfterClose.current = true;
    // Leave an unavailable application's notes open for copying until dismissed.
    if (result === "saved") select(null);
  }

  useEffect(() => {
    if (selected || !refreshAfterClose.current) return;
    refreshAfterClose.current = false;
    // Refresh after Next applies the history update, which restores router state.
    startTransition(() => router.refresh());
  }, [router, selected]);

  function restoreFocus() {
    if (opener.current?.isConnected) opener.current.focus();
    else addButton.current?.focus();
  }

  const saveListingButton = (
    <Button
      className="min-h-11"
      disabled={refreshing}
      ref={addButton}
      onClick={(event) => {
        opener.current = event.currentTarget;
        select("new");
      }}
    >
      <Plus className="size-4" aria-hidden="true" />
      Save a listing
    </Button>
  );

  return (
    <section
      aria-label="My Applications"
      aria-busy={refreshing}
      className="overflow-hidden rounded-lg border border-border bg-card shadow-xl shadow-black/20"
    >
      {applications.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
          <Bookmark
            className="size-6 text-muted-foreground"
            aria-hidden="true"
          />
          <div>
            <h2 className="font-semibold">No saved applications</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Save a listing to keep track of where you are with it.
            </p>
          </div>
          {saveListingButton}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
            <p className="text-sm text-muted-foreground">
              {applications.length}{" "}
              {applications.length === 1 ? "application" : "applications"}
            </p>
            {saveListingButton}
          </div>
          <div
            aria-hidden="true"
            className="hidden grid-cols-[minmax(0,1fr)_14rem_5rem] gap-4 border-b border-border bg-background/60 px-6 py-2.5 text-sm font-medium text-muted-foreground sm:grid"
          >
            <span>Listing</span>
            <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3">
              <span>Stage</span>
              <span>Visibility</span>
            </div>
          </div>
          <ul className="divide-y divide-border">
            {applications.map((row) => (
              <li
                key={row.id}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_14rem_5rem] sm:gap-x-4 sm:px-6"
              >
                <div className="min-w-0">
                  <p className="break-words font-medium">{row.job.title}</p>
                  <p className="break-words text-sm text-muted-foreground">
                    {row.job.companyLabel} ·{" "}
                    {JOB_BOARD.JOB_TRACK_LABELS[row.job.track]}
                  </p>
                </div>
                <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2 sm:col-span-1 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge className="text-sm" variant="secondary">
                      {JOB_BOARD.APPLICATION_STAGE_LABELS[row.stage]}
                    </Badge>
                    {row.round !== null && (
                      <span className="text-sm text-muted-foreground">
                        Round {row.round}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {row.stage === "saved"
                      ? "Only you"
                      : row.visibility === "private"
                        ? "Private"
                        : "Community"}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="col-start-2 row-start-1 min-h-11 min-w-14 justify-self-end sm:col-start-3 sm:row-start-auto"
                  aria-label={`Edit ${row.job.title} at ${row.job.companyLabel}`}
                  disabled={refreshing}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    select(row.id);
                  }}
                >
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {selected === "new" && (
        <SaveListingDialog
          trackedJobIds={applications.map((row) => row.job.id)}
          onClose={() => select(null)}
          onResult={onResult}
          restoreFocus={restoreFocus}
        />
      )}
      {selected && selected !== "new" && (
        <SelectedApplication
          key={selected}
          application={application}
          onClose={() => select(null)}
          onResult={onResult}
          restoreFocus={restoreFocus}
        />
      )}
    </section>
  );
}

function SelectedApplication({
  application,
  ...actions
}: ApplicationDialogActions & {
  application: CareerApplication | undefined;
}) {
  // A late removal can arrive after Back and a second open of the same row.
  // Keep that editor mounted for copying notes, but never reopen a dead link.
  const [opened] = useState(application);
  const row = application ?? opened;
  if (!row) {
    return (
      <p
        role="status"
        className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-6"
      >
        This application is no longer available.
      </p>
    );
  }
  return (
    <ApplicationDialog {...actions} application={row} removed={!application} />
  );
}
