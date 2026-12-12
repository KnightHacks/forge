"use client";

import { useId, useRef, useState } from "react";
import { Bell } from "lucide-react";

import { JOB_BOARD } from "@forge/consts";
import { Button } from "@forge/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@forge/ui/dialog";
import { Label } from "@forge/ui/label";
import { Skeleton } from "@forge/ui/skeleton";
import { Switch } from "@forge/ui/switch";
import { toast } from "@forge/ui/toast";

import { api } from "~/trpc/react";
import { CareerAlertRules } from "./career-alert-rules";

export function CareerPingPreferences() {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          <Bell className="size-4" aria-hidden="true" />
          Ping preferences
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[90svh] w-[calc(100%-2rem)] gap-5 bg-card p-4 sm:max-w-xl sm:p-6 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
      >
        <DialogHeader className="pr-11 text-left">
          <DialogTitle ref={title} tabIndex={-1} className="focus:outline-none">
            Ping preferences
          </DialogTitle>
          <DialogDescription>
            Choose what Knight Hacks pings you about in Discord.
          </DialogDescription>
        </DialogHeader>
        <CareerAlertRules />
        <CareerDigestPreferences />
      </DialogContent>
    </Dialog>
  );
}

function CareerDigestPreferences() {
  const id = useId();
  const [unsynced, setUnsynced] = useState<
    Partial<Record<JOB_BOARD.JobTrack, boolean>>
  >({});
  const utils = api.useUtils();
  const subscriptions = api.jobBoard.listDigestSubscriptions.useQuery();
  const save = api.jobBoard.setDigestSubscription.useMutation({
    async onSuccess(result, { track }) {
      await utils.jobBoard.listDigestSubscriptions.invalidate();
      setUnsynced((current) => ({ ...current, [track]: !result.roleSynced }));
      if (result.roleSynced) toast.success("Digest preference saved.");
    },
    onError(error) {
      toast.error(error.message);
    },
  });

  return (
    <section
      aria-labelledby={id}
      className="space-y-3 border-t border-border pt-4"
    >
      <div className="space-y-1">
        <h3 id={id} className="font-semibold">
          Daily digests
        </h3>
        <p className="text-sm text-muted-foreground">
          Get a roundup of all new listings for each track.
        </p>
      </div>
      {subscriptions.isPending ? (
        <Skeleton
          aria-label="Loading daily digests"
          className="h-20 rounded-md"
        />
      ) : subscriptions.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            Couldn’t load your digests.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void subscriptions.refetch()}
          >
            Retry digests
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-md border border-border bg-background/60">
          {JOB_BOARD.JOB_TRACKS.map((track) => (
            <div
              key={track}
              className="flex items-center justify-between gap-3 px-3"
            >
              <div className="min-w-0">
                <Label
                  htmlFor={`${id}-${track}`}
                  className="flex min-h-11 cursor-pointer items-center py-2"
                >
                  {JOB_BOARD.JOB_TRACK_LABELS[track]} digest
                </Label>
                {unsynced[track] && (
                  <p
                    id={`${id}-${track}-status`}
                    role="status"
                    className="pb-2 text-sm text-muted-foreground"
                  >
                    Preference saved. Discord role sync is unavailable.
                  </p>
                )}
              </div>
              <Switch
                id={`${id}-${track}`}
                checked={subscriptions.data[track]}
                disabled={save.isPending}
                aria-describedby={
                  unsynced[track] ? `${id}-${track}-status` : undefined
                }
                onCheckedChange={(enabled) => save.mutate({ track, enabled })}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
