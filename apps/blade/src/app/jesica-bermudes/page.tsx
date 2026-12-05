import type { Metadata } from "next";

import {
  CREDITS,
  EMAIL,
  EXPERIENCE,
  INTERLUDE,
  PROFILE_LINKS,
  WORKS,
} from "./content";
import { MovementHeading } from "./movement-heading";
import { TrackRow } from "./track-row";

export const metadata: Metadata = {
  title: "Jesica Bermudes · Dev Team Application",
};

export default function JesicaBermudesPage() {
  return (
    <div className="bg-[#FBF8F4] text-[#1B1A1F]">
      <section aria-labelledby="jb-name">
        <div className="mx-auto max-w-[1000px] px-8">
          <header>
            <div>
              <span>Knight Hacks · Dev Team</span>
              <span>Now playing: undergrad research, LLM security</span>
            </div>
            <nav aria-label="Page">
              <a href="#experience">Experience</a>
              <a href="#works">Works</a>
              <a href="#credits">Credits</a>
            </nav>
          </header>

          <p>About me</p>
          <h1 id="jb-name">
            Jesica
            <br />
            <span>Bermudes</span>
          </h1>

          <div>
            <p>
              Computer science with a minor in mathematics, graduating December
              2027, here for both spring and fall. Right now I’m doing undergrad
              research in LLM security and embedded systems, but I love building
              full-stack applications and having fun with UI/UX design.
            </p>
            <div>
              <a href="#">Résumé ↓</a>
              <div>
                {PROFILE_LINKS.map((link) => (
                  <a key={link.label} href={link.href}>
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
          <h2 id="jb-credits">Credits</h2>
          <dl>
            {CREDITS.map((credit) => (
              <div key={credit.label}>
                <dt>{credit.label}</dt>
                <dd>{credit.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
