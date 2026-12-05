import type { Metadata } from "next";

import { cn } from "@forge/ui";

import {
  CREDITS,
  EMAIL,
  EXPERIENCE,
  INTERLUDE,
  NAV_LINKS,
  PROFILE_LINKS,
  WORKS,
} from "./content";
import { cap, cormorant } from "./fonts";
import { MovementHeading } from "./movement-heading";
import { Petals } from "./petals";
import { Section } from "./section";
import { CreditsStrokes, HeroStrokes } from "./strokes";
import { TrackRow } from "./track-row";
import {
  ExperienceSplash,
  HeroWash,
  InterludeSplash,
  PaperGrain,
  WorksWash,
} from "./washes";

import "./jesica-bermudes.css";

export const metadata: Metadata = {
  title: "Jesica Bermudes · Dev Team Application",
};

export default function JesicaBermudesPage() {
  return (
    <main className="jb-page bg-(--jb-paper) text-(--jb-ink) [&_a:focus-visible]:outline-(--jb-red) relative overflow-hidden font-sans text-[15px] leading-[1.65] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4">
      <PaperGrain />
      <Petals />

      <Section
        labelledBy="jb-name"
        className="pb-30 pt-9"
        decor={
          <>
            <HeroWash />
            <HeroStrokes />
          </>
        }
      >
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={cap}>Knight Hacks · Dev Team</span>
            <span className={cn(cap, "text-[9px] opacity-65")}>
              Now playing: undergrad research, LLM security
            </span>
          </div>
          <nav aria-label="Page" className="flex flex-wrap gap-6">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={cn(cap, "hover:text-(--jb-red)")}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </header>

        <p className={cn(cap, "mb-4.5 mt-32.5 text-(--jb-red)")}>About me</p>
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

        <div className="mt-11.5 flex flex-wrap items-end gap-14">
          <p className="max-w-110 text-base">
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
                "bg-(--jb-red) text-(--jb-paper) min-h-11 rounded-full px-6 py-3.5 text-[13px] tracking-[0.22em]",
              )}
            >
              Résumé <span aria-hidden="true">↓</span>
            </a>
            <div className="gap-5.5 flex flex-wrap">
              {PROFILE_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    cap,
                    "border-(--jb-ink)/35 hover:text-(--jb-red) border-b pb-0.5 text-[13px] tracking-[0.2em]",
                  )}
                >
                  {link.label}
                </a>
              ))}
            </div>
            <a
              href={`mailto:${EMAIL}`}
              className="border-(--jb-ink)/35 hover:text-(--jb-red) border-b"
            >
              {EMAIL}
            </a>
          </div>
        </div>
      </Section>

      <Section
        id="experience"
        labelledBy="jb-exp"
        className="pb-27.5 pt-10"
        decor={<ExperienceSplash />}
      >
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
      </Section>

      <Section
        id="works"
        labelledBy="jb-works"
        className="bg-(--jb-blush) py-27.5"
        decor={<WorksWash />}
      >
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
      </Section>

      <Section
        labelledBy="jb-interlude"
        className="py-27.5"
        decor={<InterludeSplash />}
      >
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
      </Section>

      <Section
        id="credits"
        labelledBy="jb-credits"
        className="bg-(--jb-lilac) pb-32.5 pt-27.5"
        decor={<CreditsStrokes />}
      >
        <h2
          id="jb-credits"
          className={cn(
            cormorant.className,
            "mb-11 text-[84px] font-light italic leading-none",
          )}
        >
          Credits
        </h2>
        <dl className="gap-x-13 gap-y-7.5 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
          {CREDITS.map((credit) => (
            <div key={credit.label}>
              <dt className={cn(cap, "text-(--jb-red) text-[10px]")}>
                {credit.label}
              </dt>
              <dd className="mt-2">{credit.value}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </main>
  );
}
