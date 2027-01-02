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
    <article className="jb-track border-(--jb-ink)/14 grid grid-cols-1 gap-x-10 gap-y-2 border-t py-8 min-[721px]:grid-cols-[minmax(0,190px)_minmax(0,1fr)]">
      <div>
        <div
          className={cn(
            cormorant.className,
            "text-(--jb-red) text-[46px] font-light leading-none",
          )}
        >
          {track.number}
        </div>
        <p className={cn(cap, "mt-2.5 text-[10px] opacity-70")}>{track.meta}</p>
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
          <p className={cn(cap, "mb-3 mt-1.5 text-[10px]")}>{track.subtitle}</p>
        )}
        <p className={track.subtitle ? undefined : "mt-2.5"}>{track.body}</p>
        {track.tags && (
          <p className={cn(cap, "mt-2.5 text-[10px] opacity-70")}>
            {track.tags}
          </p>
        )}
        {track.link && (
          <a
            href={track.link.href}
            target="_blank"
            rel="noreferrer"
            className={cn(
              cap,
              "text-(--jb-red) mt-3 inline-block text-[10px] underline",
            )}
          >
            {track.link.label} <span aria-hidden="true">→</span>
          </a>
        )}
      </div>
    </article>
  );
}
