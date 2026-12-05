import { cn } from "@forge/ui";

import { cap, cormorant } from "./fonts";

export function MovementHeading({
  numeral,
  caption,
  title,
  id,
  line,
}: {
  numeral: string;
  caption: string;
  title: string;
  id: string;
  line: string;
}) {
  return (
    <div className="mb-7.5 flex flex-wrap items-end gap-6">
      <span
        aria-hidden="true"
        className={cn(
          cormorant.className,
          "text-(--jb-red) text-[88px] font-light italic leading-[0.8] sm:text-[110px]",
        )}
      >
        {numeral}
      </span>
      <div>
        <p className={cn(cap, "mb-1 text-[10px] opacity-70")}>{caption}</p>
        <h2
          id={id}
          className={cn(
            cormorant.className,
            "text-[44px] leading-none sm:text-[54px]",
          )}
        >
          {title}
        </h2>
      </div>
      <svg
        aria-hidden="true"
        viewBox="0 0 400 40"
        fill="none"
        className="min-w-30 h-10 flex-1"
      >
        <path
          className="jb-stroke stroke-(--jb-ink)"
          d={line}
          strokeWidth={0.7}
        />
      </svg>
    </div>
  );
}
