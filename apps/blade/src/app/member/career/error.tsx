"use client";

import { Button } from "@forge/ui/button";

export default function CareerError({ reset }: { reset: () => void }) {
  return (
    <main className="container max-w-6xl py-8">
      <div className="space-y-3 rounded-lg border border-border bg-card p-5">
        <h1 className="text-2xl font-semibold">Career could not load</h1>
        <Button type="button" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
