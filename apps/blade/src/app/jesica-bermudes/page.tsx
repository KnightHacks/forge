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
import { Petals } from "./petals";
import { CreditsStrokes, HeroStrokes } from "./strokes";
import { TrackRow } from "./track-row";
import { HeroWash, PaperGrain, Splashes, WorksWash } from "./washes";

import "./jesica-bermudes.css";

export const metadata: Metadata = {
  title: "Jesica Bermudes · Dev Team Application",
};

export default function JesicaBermudesPage() {
  return (
    <main className="relative overflow-hidden bg-[#FBF8F4] font-sans text-[15px] leading-[1.65] text-[#1B1A1F] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-[#A3172F]">
      <PaperGrain />
      <Petals />
      <Splashes />

      <section aria-labelledby="jb-name" className="relative pb-[120px] pt-9">
        <HeroWash />
        <HeroStrokes />
        <div className="relative mx-auto max-w-[1064px] px-8">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className={cap}>Knight Hacks · Dev Team</span>
              <span className={cn(cap, "text-[9px] opacity-65")}>
                Now playing: undergrad research, LLM security
              </span>
            </div>
            <nav aria-label="Page" className="flex flex-wrap gap-6">
              <a
                href="#experience"
                className={cn(cap, "hover:text-[#A3172F]!")}
              >
                Experience
              </a>
              <a href="#works" className={cn(cap, "hover:text-[#A3172F]!")}>
                Works
              </a>
              <a href="#credits" className={cn(cap, "hover:text-[#A3172F]!")}>
                Credits
              </a>
            </nav>
          </header>

          <p className={cn(cap, "mb-[18px] mt-[130px] text-[#A3172F]")}>
            About me
          </p>
          <h1
            id="jb-name"
            className={cn(
              cormorant.className,
              "text-[clamp(52px,14vw,150px)] font-light italic leading-[0.86] tracking-[-0.02em]",
            )}
          >
            Jesica
            <br />
            <span className="pl-[1.4em]">Bermudes</span>
          </h1>

          <div className="mt-[46px] flex flex-wrap items-end gap-14">
            <p className="max-w-[440px] text-base">
              Computer science with a minor in mathematics, graduating December
              2027, here for both spring and fall. Right now I’m doing undergrad
              research in LLM security and embedded systems, but I love building
              full-stack applications and having fun with UI/UX design.
            </p>
            <div className="flex flex-col items-start gap-3.5">
              <a
                href="/jesica-bermudes/resume.pdf"
                className={cn(
                  cap,
                  "text-[#FBF8F4]! min-h-11 rounded-full bg-[#A3172F] px-6 py-3.5 text-[13px] tracking-[0.22em]",
                )}
              >
                Résumé <span aria-hidden="true">↓</span>
              </a>
              <div className="flex flex-wrap gap-[22px]">
                {PROFILE_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      cap,
                      "hover:text-[#A3172F]! border-b border-[#1B1A1F]/35 pb-0.5 text-[13px] tracking-[0.2em]",
                    )}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
              <a
                href={`mailto:${EMAIL}`}
                className="hover:text-[#A3172F]! border-b border-[#1B1A1F]/35"
              >
                {EMAIL}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section
        id="experience"
        aria-labelledby="jb-exp"
        className="relative pb-[110px] pt-10"
      >
        <div className="mx-auto max-w-[1064px] px-8">
          <MovementHeading
            numeral="I"
            caption="First movement"
            title="Experience"
            id="jb-exp"
            line="M4 30 C 90 6, 200 34, 396 12"
          />
          {EXPERIENCE.map((track) => (
            <TrackRow key={track.number} track={track} />
          ))}
        </div>
      </section>

      <section
        id="works"
        aria-labelledby="jb-works"
        className="relative bg-[#F6EBEC] py-[110px]"
      >
        <WorksWash />
        <div className="relative mx-auto max-w-[1064px] px-8">
          <MovementHeading
            numeral="II"
            caption="Second movement"
            title="Works"
            id="jb-works"
            line="M4 14 C 120 36, 240 4, 396 26"
          />
          {WORKS.map((track) => (
            <TrackRow key={track.number} track={track} variant="project" />
          ))}
        </div>
      </section>

      <section aria-labelledby="jb-interlude" className="relative py-[110px]">
        <div className="mx-auto max-w-[1064px] px-8">
          <MovementHeading
            numeral="III"
            caption="Third movement"
            title="Interlude"
            id="jb-interlude"
            line="M4 28 C 100 10, 260 30, 396 8"
          />
          {INTERLUDE.map((track) => (
            <TrackRow key={track.number} track={track} />
          ))}
        </div>
      </section>

      <section
        id="credits"
        aria-labelledby="jb-credits"
        className="relative bg-[#F1EEF2] pb-[130px] pt-[110px]"
      >
        <CreditsStrokes />
        <div className="relative mx-auto max-w-[1064px] px-8">
          <h2
            id="jb-credits"
            className={cn(
              cormorant.className,
              "mb-[44px] text-[84px] font-light italic leading-none",
            )}
          >
            Credits
          </h2>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-[52px] gap-y-[30px]">
            {CREDITS.map((credit) => (
              <div key={credit.label}>
                <dt className={cn(cap, "text-[10px] text-[#A3172F]")}>
                  {credit.label}
                </dt>
                <dd className="mt-2">{credit.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </main>
  );
}
