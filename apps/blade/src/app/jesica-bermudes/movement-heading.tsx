import { cn } from "@forge/ui";

import { cap, cormorant } from "./fonts";

export function MovementHeading({
  numeral,
  caption,
  title,
  id,
}: {
  numeral: string;
  caption: string;
  title: string;
  id: string;
}) {
  return (
    <div>
      <span
        aria-hidden="true"
        className={cn(
          cormorant.className,
          "text-[110px] font-light italic leading-[0.8] text-[#A3172F]",
        )}
      >
        {numeral}
      </span>
      <div>
        <p className={cn(cap, "text-[10px] opacity-70")}>{caption}</p>
        <h2
          id={id}
          className={cn(cormorant.className, "text-[54px] leading-none")}
        >
          {title}
        </h2>
      </div>
    </div>
  );
}
