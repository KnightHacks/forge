import type { Track } from "./content";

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
        <div>{track.number}</div>
        <p>{track.meta}</p>
      </div>
      <div>
        <h3 data-variant={variant}>{track.title}</h3>
        {track.subtitle && <p>{track.subtitle}</p>}
        <p>{track.body}</p>
        {track.tags && <p>{track.tags}</p>}
        {track.link && <a href={track.link.href}>{track.link.label}</a>}
      </div>
    </article>
  );
}
