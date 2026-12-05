import type { Metadata } from "next";

import { cn } from "@forge/ui";

import {
  CREDITS,
  EMAIL,
  EXPERIENCE,
  INTERLUDE,
  PROFILE_LINKS,
  WORKS,
} from "./content";
import { cap, cormorant } from "./fonts";
import { MovementHeading } from "./movement-heading";
import { TrackRow } from "./track-row";

export const metadata: Metadata = {
  title: "Jesica Bermudes · Dev Team Application",
};

export default function JesicaBermudesPage() {
  return (
    <div className="bg-[#FBF8F4] font-sans text-[15px] leading-[1.65] text-[#1B1A1F]">
      <section aria-labelledby="jb-name">
        <div className="mx-auto max-w-[1000px] px-8">
          <header>
            <div>
              <span className={cap}>Knight Hacks · Dev Team</span>
              <span className={cn(cap, "text-[9px] opacity-65")}>
                Now playing: undergrad research, LLM security
              </span>
            </div>
            <nav aria-label="Page">
              <a href="#experience" className={cap}>
                Experience
              </a>
              <a href="#works" className={cap}>
                Works
              </a>
              <a href="#credits" className={cap}>
                Credits
              </a>
            </nav>
          </header>

          <p className={cn(cap, "text-[#A3172F]")}>About me</p>
          <h1
            id="jb-name"
            className={cn(
              cormorant.className,
              "text-[150px] font-light italic leading-[0.86] tracking-[-0.02em]",
            )}
          >
            Jesica
            <br />
            <span>Bermudes</span>
          </h1>

          <div>
            <p className="text-base">
              Computer science with a minor in mathematics, graduating December
              2027, here for both spring and fall. Right now I’m doing undergrad
              research in LLM security and embedded systems, but I love building
              full-stack applications and having fun with UI/UX design.
            </p>
            <div>
              <a href="#" className={cn(cap, "text-[13px] tracking-[0.22em]")}>
                Résumé ↓
              </a>
              <div>
                {PROFILE_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    className={cn(cap, "text-[13px] tracking-[0.2em]")}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
              <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
            </div>
          </div>
        </div>
      </section>

      <section id="experience" aria-labelledby="jb-exp">
        <div className="mx-auto max-w-[1000px] px-8">
          <MovementHeading
            numeral="I"
            caption="First movement"
            title="Experience"
            id="jb-exp"
          />
          {EXPERIENCE.map((track) => (
            <TrackRow key={track.number} track={track} />
          ))}
        </div>
      </section>

      <section id="works" aria-labelledby="jb-works">
        <div className="mx-auto max-w-[1000px] px-8">
          <MovementHeading
            numeral="II"
            caption="Second movement"
            title="Works"
            id="jb-works"
          />
          {WORKS.map((track) => (
            <TrackRow key={track.number} track={track} variant="project" />
          ))}
        </div>
      </section>

      <section aria-labelledby="jb-interlude">
        <div className="mx-auto max-w-[1000px] px-8">
          <MovementHeading
            numeral="III"
            caption="Third movement"
            title="Interlude"
            id="jb-interlude"
          />
          {INTERLUDE.map((track) => (
            <TrackRow key={track.number} track={track} />
          ))}
        </div>
      </section>

      <section id="credits" aria-labelledby="jb-credits">
        <div className="mx-auto max-w-[1000px] px-8">
          <h2
            id="jb-credits"
            className={cn(
              cormorant.className,
              "text-[84px] font-light italic leading-none",
            )}
          >
            Credits
          </h2>
          <dl>
            {CREDITS.map((credit) => (
              <div key={credit.label}>
                <dt className={cn(cap, "text-[10px] text-[#A3172F]")}>
                  {credit.label}
                </dt>
                <dd>{credit.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
