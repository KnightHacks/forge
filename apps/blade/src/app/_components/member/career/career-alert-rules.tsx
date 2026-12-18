"use client";

import type { FormEvent } from "react";
import { useId, useState } from "react";
import { Plus } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import type { AlertPreferenceInput } from "@forge/validators";
import { JOB_BOARD } from "@forge/consts";
import { Button } from "@forge/ui/button";
import { Label } from "@forge/ui/label";
import { Skeleton } from "@forge/ui/skeleton";
import { toast } from "@forge/ui/toast";
import {
  alertPreferenceCreateInputSchema,
  jobTrackSchema,
} from "@forge/validators";

import type { AlertTargetChoice } from "./career-alert-target-picker";
import { api } from "~/trpc/react";
import { CareerAlertTargetPicker } from "./career-alert-target-picker";

type AlertRule = RouterOutputs["jobBoard"]["listAlertPreferences"][number];

function ruleDescription(rule: AlertRule) {
  return rule.customValue === null ? rule.label : `${rule.label} · Custom text`;
}

type RuleView =
  | { mode: "list" | "add" }
  | { mode: "edit" | "remove"; rule: AlertRule };

export function CareerAlertRules() {
  const id = useId();
  const [view, setView] = useState<RuleView>({ mode: "list" });
  const utils = api.useUtils();
  const rules = api.jobBoard.listAlertPreferences.useQuery();

  function showList() {
    setView({ mode: "list" });
  }

  async function finishChange(message: string) {
    await utils.jobBoard.listAlertPreferences.invalidate();
    toast.success(message);
    showList();
  }

  const add = api.jobBoard.addAlertPreference.useMutation({
    onSuccess: () => finishChange("Alert added."),
    onError: (error) => toast.error(error.message),
  });
  const update = api.jobBoard.updateAlertPreference.useMutation({
    onSuccess: () => finishChange("Alert updated."),
    onError: (error) => toast.error(error.message),
  });
  const remove = api.jobBoard.removeAlertPreference.useMutation({
    onSuccess: () => finishChange("Alert removed."),
    onError: (error) => toast.error(error.message),
  });

  if (view.mode === "add" || view.mode === "edit") {
    const rule = view.mode === "edit" ? view.rule : undefined;
    return (
      <CareerAlertEditor
        key={rule?.id ?? "new"}
        rule={rule}
        pending={add.isPending || update.isPending}
        onCancel={showList}
        onSave={(preference) => {
          if (rule) update.mutate({ preference, preferenceId: rule.id });
          else add.mutate(preference);
        }}
      />
    );
  }

  if (view.mode === "remove") {
    const { rule } = view;
    return (
      <section
        aria-labelledby={id}
        className="space-y-3 rounded-lg border border-border bg-background/60 p-3 sm:p-4"
      >
        <h3 id={id} className="font-semibold">
          Remove this alert?
        </h3>
        <p className="break-words text-sm text-muted-foreground">
          You’ll stop getting{" "}
          {JOB_BOARD.JOB_TRACK_LABELS[rule.track].toLowerCase()} pings for{" "}
          {ruleDescription(rule)}.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={showList}
            disabled={remove.isPending}
          >
            Keep alert
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ preferenceId: rule.id })}
          >
            {remove.isPending ? "Removing…" : "Remove alert"}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby={id} className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="font-semibold">
          Job pings
        </h3>
        <Button
          type="button"
          className="min-h-11"
          onClick={() => setView({ mode: "add" })}
          disabled={rules.isPending || rules.isError}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add alert
        </Button>
      </header>
      {rules.isPending ? (
        <Skeleton aria-label="Loading job pings" className="h-16 rounded-md" />
      ) : rules.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            Couldn’t load your alerts.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void rules.refetch()}
          >
            Retry alerts
          </Button>
        </div>
      ) : rules.data.length === 0 ? (
        <p className="rounded-md border border-border bg-background/60 p-3 text-sm text-muted-foreground">
          Add a company or location to get pinged when a matching job is posted.
        </p>
      ) : (
        <ul
          aria-label="Saved alert rules"
          className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background/60"
        >
          {rules.data.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3"
            >
              <div className="min-w-0 flex-[1_1_9rem] break-words">
                <p className="font-medium">{rule.label}</p>
                <p className="text-sm text-muted-foreground">
                  {rule.kind === "company" ? "Company" : "Location"} ·{" "}
                  {JOB_BOARD.JOB_TRACK_LABELS[rule.track]}
                  {rule.customValue !== null && " · Custom text"}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 text-sm"
                  aria-label={`Edit ${ruleDescription(rule)} ${JOB_BOARD.JOB_TRACK_LABELS[rule.track]} alert`}
                  onClick={() => setView({ mode: "edit", rule })}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-sm"
                  aria-label={`Remove ${ruleDescription(rule)} ${JOB_BOARD.JOB_TRACK_LABELS[rule.track]} alert`}
                  onClick={() => setView({ mode: "remove", rule })}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CareerAlertEditor({
  rule,
  onSave,
  onCancel,
  pending,
}: {
  rule?: AlertRule;
  onSave: (input: AlertPreferenceInput) => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const id = useId();
  const [kind, setKind] = useState<JOB_BOARD.AlertTargetKind>(
    rule?.kind ?? "company",
  );
  const [track, setTrack] = useState<JOB_BOARD.JobTrack>(
    rule?.track ?? "internship",
  );
  const [choice, setChoice] = useState<AlertTargetChoice | null>(() => {
    if (!rule) return null;
    if (rule.customValue !== null) {
      return {
        label: rule.label,
        target: { kind: "other", text: rule.customValue },
      };
    }
    if (rule.kind === "location" && rule.targetKey === "remote_us") {
      return { label: rule.label, target: { kind: "remote_us" } };
    }
    return {
      label: rule.label,
      target: { kind: "option", value: rule.targetKey },
    };
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !choice) return;
    const result = alertPreferenceCreateInputSchema.safeParse({
      kind,
      track,
      target: choice.target,
    });
    if (result.success) onSave(result.data);
    else
      toast.error(
        result.error.issues[0]?.message ?? "Choose a valid alert target.",
      );
  }

  const selectClassName =
    "min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section
      aria-labelledby={id}
      className="space-y-3 rounded-lg border border-border bg-background/60 p-3 sm:p-4"
    >
      <h3 id={id} className="font-semibold">
        {rule ? "Edit job alert" : "Add job alert"}
      </h3>
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${id}-kind`}>Alert type</Label>
            <select
              id={`${id}-kind`}
              className={selectClassName}
              value={kind}
              disabled={pending}
              onChange={(event) => {
                setKind(
                  event.target.value === "location" ? "location" : "company",
                );
                setChoice(null);
              }}
            >
              <option value="company">Company</option>
              <option value="location">Location</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-track`}>Job track</Label>
            <select
              id={`${id}-track`}
              className={selectClassName}
              value={track}
              disabled={pending}
              onChange={(event) =>
                setTrack(jobTrackSchema.parse(event.target.value))
              }
            >
              {JOB_BOARD.JOB_TRACKS.map((value) => (
                <option key={value} value={value}>
                  {JOB_BOARD.JOB_TRACK_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <CareerAlertTargetPicker
          key={kind}
          kind={kind}
          selected={choice}
          disabled={pending}
          onSelect={setChoice}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            className="min-h-11"
            disabled={pending || !choice}
          >
            {pending ? "Saving…" : "Save alert"}
          </Button>
        </div>
      </form>
    </section>
  );
}
