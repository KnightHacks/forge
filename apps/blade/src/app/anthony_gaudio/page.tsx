"use client";

import { useEffect, useRef } from "react";

export default function IntroductionPage() {
  const sceneRef = useRef<HTMLElement>(null);
  const knightRef = useRef<HTMLDivElement>(null);
  const dragonRef = useRef<HTMLDivElement>(null);
  const knightSpriteRef = useRef<SVGSVGElement>(null);
  const dragonSpriteRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const knight = knightRef.current;
    const dragon = dragonRef.current;
    const knightSprite = knightSpriteRef.current;
    const dragonSprite = dragonSpriteRef.current;

    if (!scene || !knight || !dragon || !knightSprite || !dragonSprite) return;

    let x = 20;
    let dragonX = 0;
    let target = scene.clientWidth / 2 - 34;
    let direction = 1;
    let frame = 0;
    let last = performance.now();

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const move = (event: PointerEvent) => {
      const rect = scene.getBoundingClientRect();

      target = Math.max(
        0,
        Math.min(rect.width - 68, event.clientX - rect.left - 34),
      );
    };

    const animate = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const maxX = Math.max(0, scene.clientWidth - 68);

      target = Math.max(0, Math.min(maxX, target));
      x = Math.max(0, Math.min(maxX, x));

      const distance = target - x;

      // Knight movement
      if (Math.abs(distance) > 2) {
        direction = distance > 0 ? 1 : -1;

        x += Math.sign(distance) * Math.min(Math.abs(distance), 155 * dt);

        knight.classList.add("walking");
      } else {
        knight.classList.remove("walking");
      }

      // Dragon follows the knight with a delay
      const dragonMaxX = Math.max(0, scene.clientWidth - 110);

      const dragonTarget = Math.max(
        0,
        Math.min(dragonMaxX, x - 21 - direction * 28),
      );

      dragonX += (dragonTarget - dragonX) * (1 - Math.exp(-2.8 * dt));

      dragonX = Math.max(0, Math.min(dragonMaxX, dragonX));

      const hover = Math.sin(now / 450) * 9;

      knight.style.transform = `translateX(${x}px)`;

      knightSprite.style.transform = `scaleX(${direction})`;

      dragon.style.transform = `translate(${dragonX}px, ${hover}px)`;

      dragonSprite.style.transform = `scaleX(${direction})`;

      frame = requestAnimationFrame(animate);
    };

    if (reducedMotion) {
      const center = Math.max(0, scene.clientWidth / 2 - 34);

      knight.style.transform = `translateX(${center}px)`;

      dragon.style.transform = `translateX(${Math.max(0, center - 21)}px)`;

      return;
    }

    scene.addEventListener("pointermove", move);
    frame = requestAnimationFrame(animate);

    return () => {
      scene.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);

  const links = [
    {
      name: "portfolio",
      url: "https://anthonygaudio.dev",
    },
    {
      name: "Resume",
      url: "/anthony_gaudio/Resume_Anthony_Gaudio.pdf",
    },
    {
      name: "github",
      url: "https://github.com/anthonyg2311",
    },
    {
      name: "linkedin",
      url: "https://www.linkedin.com/in/anthonygaudio-77a34b32b",
    },
  ];

  return (
    <main className="knight-intro" ref={sceneRef}>
      {/* Moon */}
      <div className="moon" aria-hidden="true" />

      {/* Flying dragon */}
      <div className="pixel-dragon" ref={dragonRef} aria-hidden="true">
        <svg
          ref={dragonSpriteRef}
          viewBox="0 0 64 48"
          width="110"
          height="82"
          shapeRendering="crispEdges"
        >
          {/* Tail */}
          <path d="M25 30H17V34H9V30H3V25H8V28H16V24H25Z" fill="#684b83" />

          {/* Animated wing */}
          <g className="dragon-wing">
            <path d="M27 25V13H20V5H10V2H7V18H13V23H20V29Z" fill="#a17cbb" />
            <path d="M10 6V17H16V21H23V13H18V8Z" fill="#c4a0d8" />
            <path
              d="M7 2H11V15H15V20H21V24H27V29H20V24H12V19H7Z"
              fill="#493353"
            />
          </g>

          {/* Dragon body and head */}
          <path
            d="M22 22H40V18H47V10H51V16H59V25H63V33H48V36H27V32H22Z"
            fill="#493353"
          />

          <path
            d="M25 24H40V21H49V18H56V27H60V30H46V33H28V30H25Z"
            fill="#9874b0"
          />

          {/* Belly */}
          <path d="M29 30H45V35H29Z" fill="#d8b5cb" />

          {/* Eye */}
          <rect x="50" y="20" width="6" height="5" fill="#f7d68b" />

          <rect x="53" y="20" width="3" height="5" fill="#211827" />

          {/* Feet */}
          <path
            d="M36 33H42V40H35V37H36ZM24 31H30V38H23V35H24Z"
            fill="#76548d"
          />

          {/* Nostril */}
          <rect x="58" y="28" width="3" height="2" fill="#38283e" />
        </svg>
      </div>

      {/* Introduction */}
      <div className="intro-content">
        <h1>Anthony Gaudio</h1>

        <p>studying data science @ ucf</p>

        <div className="intro-links">
          {links.map((link, index) => (
            <a
              key={link.name}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                animationDelay: `${0.9 + index * 0.15}s`,
              }}
            >
              {link.name}
            </a>
          ))}
        </div>
      </div>

      {/* Cursor-controlled knight */}
      <div className="pixel-knight" ref={knightRef} aria-hidden="true">
        <svg
          ref={knightSpriteRef}
          viewBox="0 0 40 48"
          width="68"
          height="82"
          shapeRendering="crispEdges"
        >
          {/* Cape */}
          <path fill="#79549c" d="M7 23H14V38H3V32H7Z" />

          {/* Helmet outline */}
          <path fill="#14131c" d="M12 2H28V6H34V22H30V36H10V24H6V8H12Z" />

          {/* Helmet */}
          <path fill="#a9a7b7" d="M12 5H27V9H31V22H10V9H12Z" />

          {/* Helmet highlights */}
          <path fill="#e1dfeb" d="M14 5H26V9H14ZM10 9H14V18H10Z" />

          {/* Visor */}
          <path fill="#373444" d="M20 12H32V17H20Z" />

          <path fill="#d8b86a" d="M24 12H28V15H24Z" />

          {/* Armor */}
          <path fill="#777589" d="M12 24H28V35H12Z" />

          <path fill="#bbb9c8" d="M15 25H24V29H15Z" />

          {/* Animated legs */}
          <g className="leg-one">
            <path fill="#b3b0c1" d="M12 35H18V43H9V39H12Z" />
          </g>

          <g className="leg-two">
            <path fill="#898599" d="M22 35H28V39H31V43H22Z" />
          </g>

          {/* Sword */}
          <path fill="#cfced7" d="M34 12H38V34H34Z" />

          <path fill="#d9b96c" d="M30 32H40V36H30ZM34 36H37V43H34Z" />
        </svg>
      </div>

      <style>{`
        .knight-intro {
          position: relative;
          min-height: max(460px, 100svh);
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #49385f;
          color: white;
        }

        /* Moon */

        .knight-intro .moon {
          position: absolute;
          top: 9%;
          right: 12%;
          width: 110px;
          height: 110px;
          border-radius: 50%;
          background: #e5daee;
          box-shadow: 0 0 45px #d8c8ee40;
          animation: moonAppear 2s ease both;
          pointer-events: none;
        }

        /* Introduction */

        .knight-intro .intro-content {
          position: relative;
          z-index: 2;
          text-align: center;
          padding: 24px;
        }

        .knight-intro .intro-content h1 {
          font-family: Georgia, serif;
          font-size: clamp(40px, 7vw, 90px);
          font-style: italic;
          font-weight: normal;
          line-height: 1.15;
          color: #f4edf9;
          margin: 0;
          animation: knightFadeUp 1.3s .3s both;
        }

        .knight-intro .intro-content p {
          margin-top: 16px;
          font-size: 20px;
          color: #d8c6e8;
          animation: knightFadeUp 1.3s .6s both;
        }

        /* Links */

        .knight-intro .intro-links {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 14px;
          margin-top: 32px;
        }

        .knight-intro .intro-links a {
          color: #f4ecff;
          text-decoration: none;
          border: 1px solid #ffffff30;
          background: #ffffff08;
          padding: 12px 24px;
          border-radius: 30px;
          transition:
            translate .3s ease,
            background .3s ease,
            border-color .3s ease,
            box-shadow .3s ease;
          animation: knightFadeUp 1.3s both;
        }

        .knight-intro .intro-links a:hover {
          translate: 0 -4px;
          background: #ffffff20;
          border-color: #d8c6e8;
          box-shadow: 0 0 20px #c3a4e425;
        }

        .knight-intro .intro-links a:focus-visible {
          outline: 2px solid #e5daee;
          outline-offset: 4px;
        }

        /* Knight */

        .knight-intro .pixel-knight {
          position: absolute;
          bottom: 15px;
          left: 0;
          width: 68px;
          z-index: 3;
          pointer-events: none;
        }

        .pixel-knight .leg-one,
        .pixel-knight .leg-two {
          transform-box: fill-box;
          transform-origin: top center;
        }

        .pixel-knight.walking .leg-one {
          animation: knightStep .34s steps(2, end)
            infinite alternate;
        }

        .pixel-knight.walking .leg-two {
          animation: knightStep .34s steps(2, end)
            infinite alternate-reverse;
        }

        /* Dragon */

        .knight-intro .pixel-dragon {
          position: absolute;
          top: 12%;
          left: 0;
          width: 110px;
          z-index: 1;
          pointer-events: none;
        }

        .dragon-wing {
          transform-origin: 27px 26px;
          animation: dragonFlap .45s ease-in-out
            infinite alternate;
        }

        /* Animations */

        @keyframes knightFadeUp {
          from {
            opacity: 0;
            transform: translateY(25px);
          }

          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes moonAppear {
          from {
            opacity: 0;
            transform: translateY(30px);
          }

          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes knightStep {
          from {
            transform: rotate(-20deg);
          }

          to {
            transform: rotate(20deg);
          }
        }

        @keyframes dragonFlap {
          from {
            transform: scaleY(1);
          }

          to {
            transform: scaleY(.25) skewX(-12deg);
          }
        }

        /* Mobile */

        @media (max-width: 600px) {
          .knight-intro .moon {
            width: 70px;
            height: 70px;
          }

          .knight-intro .pixel-dragon {
            top: 8%;
          }

          .knight-intro .intro-content p {
            font-size: 16px;
          }

          .knight-intro .intro-links {
            gap: 10px;
          }

          .knight-intro .intro-links a {
            padding: 10px 18px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .knight-intro * {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>
    </main>
  );
}
