"use client";

import { useId, useState } from "react";

import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";

const COLLAPSED_LINES = 8;
const COLLAPSED_LENGTH = 600;

export function CareerJobDescription({ text }: { text: string }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const long =
    text.length > COLLAPSED_LENGTH || text.split("\n").length > COLLAPSED_LINES;
  return (
    <>
      <p
        id={id}
        className={cn(
          "max-w-3xl whitespace-pre-line break-words text-sm leading-6 text-foreground/90",
          long && !expanded && "line-clamp-8",
        )}
      >
        {text}
      </p>
      {long && (
        <Button
          variant="outline"
          className="min-h-11"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : "Show full description"}
        </Button>
      )}
    </>
  );
}
