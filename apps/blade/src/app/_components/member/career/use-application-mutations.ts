import { useLayoutEffect, useRef } from "react";

import { toast } from "@forge/ui/toast";

import { api } from "~/trpc/react";

export type DialogResult = "saved" | "missing" | "closed";
type ResultHandler = (result: DialogResult) => void;

// A second open of the same application has the same URL but a new draft.
function useDialogResult(onResult: ResultHandler) {
  const open = useRef(false);
  useLayoutEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return (result: "saved" | "missing") =>
    onResult(open.current ? result : "closed");
}

export function useSaveListing(onResult: ResultHandler) {
  const report = useDialogResult(onResult);
  return api.jobBoard.saveApplication.useMutation({
    onSuccess() {
      toast.success("Listing saved.");
      report("saved");
    },
    onError(error) {
      toast.error(error.message);
    },
  });
}

export function useApplicationMutations(onResult: ResultHandler) {
  const report = useDialogResult(onResult);
  const update = api.jobBoard.updateApplication.useMutation({
    onSuccess() {
      toast.success("Application updated.");
      report("saved");
    },
    onError(error) {
      if (error.data?.code === "NOT_FOUND") {
        report("missing");
        return;
      }
      toast.error(error.message);
    },
  });
  const remove = api.jobBoard.removeApplication.useMutation({
    onSuccess() {
      toast.success("Application removed.");
      report("saved");
    },
    onError(error) {
      if (error.data?.code === "NOT_FOUND") {
        report("missing");
        return;
      }
      toast.error(error.message);
    },
  });
  const pending = update.isPending || remove.isPending;
  const missing =
    update.error?.data?.code === "NOT_FOUND" ||
    remove.error?.data?.code === "NOT_FOUND";
  return { update, remove, pending, missing };
}
