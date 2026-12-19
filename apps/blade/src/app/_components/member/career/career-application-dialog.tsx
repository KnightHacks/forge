"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";

import type { ApplicationUpdateInput } from "@forge/validators";
import { JOB_BOARD } from "@forge/consts";
import { Button } from "@forge/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@forge/ui/dialog";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";
import { Textarea } from "@forge/ui/textarea";
import { applicationStageSchema, stageAllowsRound } from "@forge/validators";

import type { CareerApplication } from "./career-applications";
import type { DialogResult } from "./use-application-mutations";
import { api } from "~/trpc/react";
import {
  useApplicationMutations,
  useSaveListing,
} from "./use-application-mutations";

export interface ApplicationDialogActions {
  onClose: () => void;
  onResult: (result: DialogResult) => void;
  restoreFocus: () => void;
}

function TrackerDialog({
  children,
  description,
  onClose,
  pending,
  restoreFocus,
  title,
}: Pick<ApplicationDialogActions, "onClose" | "restoreFocus"> & {
  children: ReactNode;
  description: string;
  pending: boolean;
  title: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        className="max-h-[90svh] w-[calc(100%-2rem)] bg-card p-4 sm:p-6 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogHeader className="pr-11 text-left">
          <DialogTitle
            ref={heading}
            tabIndex={-1}
            className="break-words focus:outline-none"
          >
            {title}
          </DialogTitle>
          <DialogDescription className="break-words">
            {description}
          </DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function SaveListingDialog({
  onClose,
  onResult,
  restoreFocus,
  trackedJobIds,
}: ApplicationDialogActions & { trackedJobIds: string[] }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const searchId = useId();
  const term = search.trim();

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const enabled = query === term && term.length !== 1;
  const results = api.jobBoard.searchJobs.useQuery(
    {
      category: undefined,
      cityKey: undefined,
      company: undefined,
      companyQuery: undefined,
      includeInactive: false,
      limit: 10,
      page,
      postedWithin: undefined,
      query,
      remoteUs: undefined,
      sort: undefined,
      state: undefined,
      track: undefined,
    },
    { enabled },
  );
  const save = useSaveListing(onResult);

  return (
    <TrackerDialog
      title="Save a listing"
      description="Choose a job to add to My Applications."
      pending={save.isPending}
      onClose={onClose}
      restoreFocus={restoreFocus}
    >
      <div className="space-y-2">
        <Label htmlFor={searchId}>Company or role</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={searchId}
            className="min-h-11 pl-9"
            placeholder="Search listings"
            disabled={save.isPending}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
          />
        </div>
      </div>

      <div aria-live="polite" className="min-w-0">
        {term.length === 1 ? (
          <p className="text-sm text-muted-foreground">
            Enter at least 2 characters to search.
          </p>
        ) : !enabled || results.isPending ? (
          <p className="text-sm text-muted-foreground">
            {term ? "Searching…" : "Loading recent listings…"}
          </p>
        ) : results.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Could not load listings.
            </p>
            <Button
              variant="outline"
              type="button"
              className="min-h-11"
              onClick={() => void results.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : results.data.jobs.length === 0 && page === 1 ? (
          <p className="text-sm text-muted-foreground">
            {term
              ? "No listings match your search."
              : "No active listings yet."}
          </p>
        ) : (
          <div className="space-y-2">
            {!term && (
              <h3 className="text-sm font-medium text-muted-foreground">
                Recent listings
              </h3>
            )}
            <ul
              aria-label={term ? "Matching listings" : "Recent listings"}
              className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background/60"
            >
              {results.data.jobs.map((job) => {
                const tracked = trackedJobIds.includes(job.id);
                const details = [
                  job.companyLabel,
                  JOB_BOARD.JOB_TRACK_LABELS[job.track],
                  ...job.locations.map((location) => location.sourceText),
                ].join(" · ");
                return (
                  <li
                    key={job.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">
                        {job.title}
                      </p>
                      <p className="break-words text-sm text-muted-foreground">
                        {details}
                      </p>
                    </div>
                    {tracked ? (
                      <span className="shrink-0 text-sm text-muted-foreground">
                        Saved
                      </span>
                    ) : (
                      <Button
                        className="min-h-11 shrink-0"
                        variant="outline"
                        type="button"
                        disabled={save.isPending}
                        aria-label={`Save ${job.title} at ${details}`}
                        onClick={() => save.mutate({ jobId: job.id })}
                      >
                        Save
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            {(page > 1 || results.data.total > results.data.limit) && (
              <nav
                aria-label="Listing search pages"
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={page === 1 || save.isPending}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <span>Page {page}</span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={
                    page * results.data.limit >= results.data.total ||
                    save.isPending
                  }
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </div>
        )}
      </div>
    </TrackerDialog>
  );
}

function getApplicationDraft(application: CareerApplication) {
  return {
    stage: application.stage,
    round: application.round?.toString() ?? "",
    interviewLabel: application.interviewLabel ?? "",
    notes: application.privateNotes ?? "",
    isPrivate: application.visibility === "private",
  };
}

type ApplicationDraft = ReturnType<typeof getApplicationDraft>;

function getApplicationChanges(
  original: ApplicationDraft,
  draft: ApplicationDraft,
) {
  const canSetRound = stageAllowsRound(draft.stage);
  const changes: Omit<ApplicationUpdateInput, "applicationId"> = {};
  if (draft.stage !== original.stage) changes.stage = draft.stage;
  if (canSetRound && draft.round !== original.round)
    changes.round = draft.round ? Number(draft.round) : null;
  if (
    canSetRound &&
    draft.interviewLabel.trim() !== original.interviewLabel.trim()
  )
    changes.interviewLabel = draft.interviewLabel.trim() || null;
  if (draft.notes.trim() !== original.notes.trim())
    changes.privateNotes = draft.notes.trim() || null;
  if (draft.isPrivate !== original.isPrivate)
    changes.visibility = draft.isPrivate ? "private" : "community";
  return { canSetRound, changes };
}

export function ApplicationDialog({
  application,
  removed,
  onClose,
  onResult,
  restoreFocus,
}: ApplicationDialogActions & {
  application: CareerApplication;
  removed: boolean;
}) {
  const id = useId();
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Reconcile untouched fields (especially privacy) after a late save.
  const original = getApplicationDraft(application);
  const [edits, setEdits] = useState<Partial<ApplicationDraft>>({});
  const draft = { ...original, ...edits };
  const {
    update,
    remove,
    pending,
    missing: notFound,
  } = useApplicationMutations(onResult);
  const missing = removed || notFound;
  const { canSetRound, changes } = getApplicationChanges(original, draft);
  const hasChanges = Object.keys(changes).length > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || missing || confirmRemove || !hasChanges) return;
    update.mutate({ applicationId: application.id, ...changes });
  }

  return (
    <TrackerDialog
      title={application.job.title}
      description={application.job.companyLabel}
      pending={pending}
      onClose={onClose}
      restoreFocus={restoreFocus}
    >
      {confirmRemove && !missing ? (
        <>
          <p className="text-sm text-muted-foreground">
            Remove this application and its saved progress and notes?
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={() => setConfirmRemove(false)}
            >
              Keep application
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={pending}
              onClick={() => remove.mutate({ applicationId: application.id })}
            >
              Confirm removal
            </Button>
          </DialogFooter>
        </>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          {missing && (
            <p role="alert" className="text-sm">
              This application is no longer available. Copy any notes you want
              to keep before closing.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor={`${id}-stage`}>Stage</Label>
            <select
              id={`${id}-stage`}
              disabled={pending || missing}
              value={draft.stage}
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onChange={(event) => {
                const stage = applicationStageSchema.parse(event.target.value);
                setEdits({ ...edits, stage });
              }}
            >
              {JOB_BOARD.APPLICATION_STAGES.map((value) => (
                <option key={value} value={value}>
                  {JOB_BOARD.APPLICATION_STAGE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          {canSetRound && (
            <div className="grid gap-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <div className="space-y-2">
                <Label htmlFor={`${id}-round`}>Round</Label>
                <Input
                  id={`${id}-round`}
                  disabled={pending || missing}
                  className="min-h-11"
                  type="number"
                  min={1}
                  max={JOB_BOARD.MAX_APPLICATION_ROUND}
                  step={1}
                  value={draft.round}
                  onChange={(event) =>
                    setEdits({ ...edits, round: event.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${id}-label`}>Interview label</Label>
                <Input
                  id={`${id}-label`}
                  disabled={pending || missing}
                  className="min-h-11"
                  value={draft.interviewLabel}
                  maxLength={JOB_BOARD.MAX_APPLICATION_INTERVIEW_LABEL_LENGTH}
                  onChange={(event) =>
                    setEdits({ ...edits, interviewLabel: event.target.value })
                  }
                />
              </div>
            </div>
          )}
          <div>
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                disabled={pending || missing}
                className="size-4 accent-primary"
                aria-describedby={`${id}-visibility`}
                checked={draft.isPrivate}
                onChange={(event) =>
                  setEdits({ ...edits, isPrivate: event.target.checked })
                }
              />
              Keep this application private
            </label>
            <p
              id={`${id}-visibility`}
              className="text-sm text-muted-foreground"
            >
              When shared, signed-in members can see your progress after Saved.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-notes`}>Private notes</Label>
            <Textarea
              id={`${id}-notes`}
              disabled={pending}
              readOnly={missing}
              value={draft.notes}
              aria-describedby={`${id}-notes-help`}
              maxLength={JOB_BOARD.MAX_APPLICATION_NOTES_LENGTH}
              onChange={(event) =>
                setEdits({ ...edits, notes: event.target.value })
              }
            />
            <p
              id={`${id}-notes-help`}
              className="text-sm text-muted-foreground"
            >
              Only you can see these notes.
            </p>
          </div>
          {missing ? (
            <DialogFooter>
              <Button type="button" className="min-h-11" onClick={onClose}>
                Close editor
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending}
                onClick={() => setConfirmRemove(true)}
              >
                Remove application
              </Button>
              <Button
                type="submit"
                className="min-h-11"
                disabled={pending || !hasChanges}
              >
                {update.isPending ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          )}
        </form>
      )}
    </TrackerDialog>
  );
}
