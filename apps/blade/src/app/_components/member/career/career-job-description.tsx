"use client";

import { useId, useState } from "react";

import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";

import { jobDescriptionBlocks } from "./job-display";

// Past either of these the text is taller than the collapsed height.
const COLLAPSED_LINES = 10;
const COLLAPSED_LENGTH = 900;

export function CareerJobDescription({ text }: { text: string }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const long =
    text.length > COLLAPSED_LENGTH ||
    text.split("\n").filter(Boolean).length > COLLAPSED_LINES;
  return (
    <>
      <div
        id={id}
        className={cn(
          "max-w-prose space-y-3 break-words text-[0.9375rem] leading-7 text-foreground/80",
          long &&
            !expanded &&
            "max-h-80 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
        )}
      >
        {jobDescriptionBlocks(text).map((block, index) => {
          if (block.kind === "list")
            return (
              <ul
                key={index}
                className="list-disc space-y-1.5 pl-5 marker:text-primary"
              >
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="pl-1">
                    {item}
                  </li>
                ))}
              </ul>
            );
          if (block.kind === "heading")
            return (
              <h4
                key={index}
                className="pt-4 text-base font-semibold text-foreground first:pt-0"
              >
                {block.text}
              </h4>
            );
          return <p key={index}>{block.text}</p>;
        })}
      </div>
      {long && (
        <Button
          variant="outline"
          className="mt-4 min-h-11"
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
