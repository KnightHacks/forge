import { cn } from "@forge/ui";

import type { Track } from "./content";
import { cap, cormorant } from "./fonts";

export function TrackRow({
  track,
  variant = "role",
}: {
  track: Track;
  variant?: "role" | "project";
}) {
  return (
    <article>
      <div>
        <div
          className={cn(
            cormorant.className,
            "text-[46px] font-light leading-none text-[#A3172F]",
          )}
        >
          {track.number}
        </div>
        <p className={cn(cap, "text-[10px] opacity-70")}>{track.meta}</p>
      </div>
      <div>
        <h3
          className={cn(
            cormorant.className,
            variant === "project"
              ? "text-[40px] italic leading-[1.05]"
              : "text-[32px] leading-[1.1]",
          )}
        >
          {track.title}
        </h3>
        {track.subtitle && (
          <p className={cn(cap, "text-[10px]")}>{track.subtitle}</p>
        )}
        <p>{track.body}</p>
        {track.tags && (
          <p className={cn(cap, "text-[10px] opacity-70")}>{track.tags}</p>
        )}
        {track.link && (
          <a
            href={track.link.href}
            className={cn(cap, "text-[#A3172F]! text-[10px]")}
          >
            {track.link.label}
          </a>
        )}
      </div>
    </article>
  );
}
