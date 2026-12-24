"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

import styles from "./space.module.css";

const introduction =
  "Hello, my name is Leonel Hernandez, but I prefer to go by Leo. I am a second-year computer science student at UCF and have just finished my first semester actively participating in Knight Hacks. I have a passion for web and app development, and I’m also interested in creating more projects with AI/ML. Some of my interests include music, anime, and books, especially Brandon Sanderson’s Cosmere series. I highly recommend it.";

const motivation =
  "I recently began participating in Knight Hacks as a Kickstart mentee. After having such a great experience in the program, I would like to stay involved in the Knight Hacks family. I would like to build features in Blade that require me to use tools I’m unfamiliar with. I believe that’s how I can make the most of this opportunity and grow as a developer.";

const projects = [
  {
    name: "Guiding Hands",
    icon: "✣",
    repository: "https://github.com/leonelh06-lgtm/Knight-Hacks-IX",
    content: (
      <p>
        During Knight Hacks IX, my group developed Guiding Hands, a
        rehabilitation game for people who recently lost motor function in their
        hands after a stroke. Our implementation used Google’s MediaPipe Hand
        Landmarker to track hand gestures. It ran on an NVIDIA Jetson Orin Nano,
        which set up a WebSocket connection with the locally hosted web
        application. We projected the display from a monitor onto a board and
        used a camera to capture user input through OpenCV. The gameplay
        consists of going through mazes and avoiding enemies from a top-down
        perspective. You control the character’s movement using gestures common
        in post-stroke fine motor rehabilitation.
        <Image
          src="/observatory/office-rig.png"
          alt="Guiding Hands workstation"
          width={1024}
          height={1536}
          sizes="(max-width: 500px) 80vw, 420px"
          className="mx-auto mt-4 h-auto max-h-[45svh] w-auto max-w-full"
        />
      </p>
    ),
  },
  {
    name: "PL/0 compiler & virtual machine",
    label: "PL/0",
    icon: ">_",
    repository: "https://github.com/leonelh06-lgtm/C-Compiler",
    content: (
      <p>
        I developed a lexical analyzer, a recursive-descent parser, and a symbol
        table to compile PL/0 code into instructions that run on a virtual
        machine written in C.
      </p>
    ),
  },
  {
    name: "mySPIM",
    icon: "▦",
    repository: "https://github.com/leonelh06-lgtm/mySPIM-Processor-Simulator",
    content: (
      <p>
        This 32-bit MIPS simulator is written in C and handles a total of 14
        arithmetic, memory, and branch instructions. It also manages 32
        general-purpose registers in memory.
      </p>
    ),
  },
  {
    name: "Cosmerdle",
    icon: "✦",
    repository: "https://github.com/leonelh06-lgtm/Cosmerdle",
    content: (
      <p>
        I’m currently building Cosmerdle to gain a better grasp of the
        fundamentals of web development. It’s a Wordle-style puzzle that uses
        characters from Brandon Sanderson’s Cosmere universe.
      </p>
    ),
  },
];

const planets = [
  {
    name: "About",
    sprite: "earth",
    delay: "-75s",
    content: <p>{introduction}</p>,
  },
  { name: "Projects", sprite: "saturn", delay: "-45s", content: null },
  {
    name: "Experience",
    sprite: "mars",
    delay: "-105s",
    content: (
      <>
        <h3>Knight Hacks · Mentee</h3>
        <p>
          I joined the mentorship program in September 2026 with Sebastian Noel
          and attended workshops and hackathons.
        </p>
        <h3>Kumon · Software assistant & tutor</h3>
        <p>
          The business owner tasked me with building a student application
          portal. I also integrated the Twilio API into the portal to automate
          class reminders, which improved class attendance by over 25%.
        </p>
        <h3>Lowe’s · Sales associate</h3>
        <p>I coordinated daily department tasks with teammates in Kissimmee.</p>
      </>
    ),
  },
  {
    name: "Why KH?",
    sprite: "ice",
    delay: "-15s",
    content: <p>{motivation}</p>,
  },
];

function Clock() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () =>
      setTime(
        new Date().toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <time>{time}</time>;
}

type DesktopItem = (typeof planets)[number] | (typeof projects)[number];

function Observatory() {
  const [lit, setLit] = useState(true);

  return (
    <div className={styles.landscape}>
      <button
        className={styles.observatory}
        aria-label="Observatory lights and open roof"
        aria-pressed={lit}
        title={lit ? "Close the observatory" : "Open the observatory"}
        onClick={() => setLit(!lit)}
      >
        <svg
          viewBox="1270 600 320 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="shutter" x2="0.35" y2="1">
              <stop stopColor="#838aff" />
              <stop offset=".54" stopColor="#363896" />
              <stop offset="1" stopColor="#121453" />
            </linearGradient>
          </defs>
          <g className={styles.shutter}>
            <path
              d="M1307 710 Q1310 631 1363 617 L1394 619 Q1351 651 1353 706Z"
              fill="url(#shutter)"
              stroke="#080e35"
              strokeWidth="3"
            />
            <path
              d="M1317 704 Q1322 647 1354 626 M1338 704 Q1340 654 1374 624"
              fill="none"
              stroke="#131559"
              strokeWidth="2"
            />
          </g>
          <g
            className={styles.panes}
            fill="#080e32"
            stroke="#303a83"
            strokeWidth="2"
          >
            <path d="M1292 802V759H1301V802Z M1317 797V776Q1326 756 1335 776V797Z M1365 798V760Q1377 754 1390 760V798Z M1416 798V760Q1429 754 1441 760V798Z M1468 787V760L1485 761V786Z M1497 785V765H1503V785Z" />
            <path d="M1377 758V797 M1365 778H1390 M1429 758V797 M1416 778H1441 M1476 760V786 M1468 773H1485" />
            <path d="M1270 828H1388" stroke="#464590" strokeWidth="5" />
          </g>
        </svg>
      </button>
    </div>
  );
}

export function SolarSystem() {
  const [selected, select] = useState<DesktopItem>();
  const [paused, setPaused] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  function show(item: DesktopItem) {
    setMenu(false);
    if (item.content === null) {
      setProjectsOpen(true);
      return;
    }
    select(item);
    dialog.current?.showModal();
  }

  const folders = (
    <div className={styles.folders}>
      {projects.map((project) => (
        <button key={project.name} onClick={() => show(project)}>
          <i aria-hidden="true">{project.icon}</i>
          {project.label ?? project.name}
        </button>
      ))}
    </div>
  );

  return (
    <main className={styles.space} data-paused={paused}>
      <div className={styles.sky}>
        <Observatory />
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        <i aria-hidden="true" />
      </div>
      <header>
        <h1>Leonel Hernandez</h1>
        <p>Knight Hacks Dev Team Application</p>
      </header>
      <div className={styles.system}>
        <div className={styles.sun} />
        {planets.map((planet) => (
          <button
            key={planet.name}
            className={styles.planet}
            style={{ animationDelay: planet.delay }}
            onClick={() => show(planet)}
          >
            <i
              style={{
                backgroundImage: `url(/observatory/${planet.sprite}.png)`,
              }}
            />
            <span>{planet.name}</span>
          </button>
        ))}
      </div>
      {projectsOpen && (
        <aside className={styles.window}>
          <div className={styles.bar}>
            Projects
            <button
              aria-label="Close projects"
              onClick={() => setProjectsOpen(false)}
            >
              ×
            </button>
          </div>
          {folders}
        </aside>
      )}
      <footer>
        <div
          className={styles.start}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setMenu(false);
          }}
        >
          <button aria-expanded={menu} onClick={() => setMenu(!menu)}>
            ★ <span>Start</span>
          </button>
          {menu && (
            <div>
              {planets.map((planet) => (
                <button key={planet.name} onClick={() => show(planet)}>
                  {planet.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <nav aria-label="Leonel’s links">
          <a href="/leonel-hernandez.pdf" target="_blank" rel="noreferrer">
            Résumé
          </a>
          <a href="https://github.com/leonelh06-lgtm">GitHub</a>
          <a href="https://www.linkedin.com/in/leonel-hernandez-ucf/">
            LinkedIn
          </a>
          <a href="https://leos-space.dev">Portfolio</a>
        </nav>
        <button
          className={styles.pause}
          aria-label={paused ? "Resume motion" : "Pause motion"}
          title={paused ? "Resume motion" : "Pause motion"}
          onClick={() => setPaused(!paused)}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
        <Clock />
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="planet-title"
        className={styles.window}
      >
        <div className={styles.bar}>
          <h2 id="planet-title">{selected?.name}</h2>
          <form method="dialog">
            <button aria-label="Close">×</button>
          </form>
        </div>
        <article>
          {selected?.content}
          {selected && "repository" in selected && (
            <a
              className={styles.repository}
              href={selected.repository}
              target="_blank"
              rel="noopener noreferrer"
            >
              View repository on GitHub ↗
            </a>
          )}
        </article>
      </dialog>
    </main>
  );
}
