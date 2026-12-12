import { Skeleton } from "@forge/ui/skeleton";

export default function CareerLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading Career"
      className="container max-w-6xl space-y-4 py-3 sm:py-6"
    >
      <div className="space-y-2">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-9 w-28" />
      </div>
      <Skeleton className="h-[3.375rem] w-full rounded-lg sm:w-[17rem]" />
      <Skeleton className="h-56 w-full rounded-lg" />
    </main>
  );
}
