export function HeroStrokes() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 520"
      fill="none"
      strokeLinecap="round"
      className="jb-sway pointer-events-none absolute -left-[60px] top-[60px] w-[700px] sm:w-[1300px]"
    >
      <path
        className="jb-stroke"
        d="M40 420 C 220 260, 380 120, 600 130 S 980 260, 1180 90"
        stroke="#1B1A1F"
        strokeWidth={0.9}
      />
      <path
        className="jb-stroke"
        d="M80 450 C 260 320, 430 200, 640 210 S 990 330, 1170 170"
        stroke="#1B1A1F"
        strokeWidth={0.5}
        style={{ animationDelay: "0.3s" }}
      />
      <path
        className="jb-stroke"
        d="M120 470 C 300 360, 470 260, 680 280 S 1000 390, 1160 250"
        stroke="#8C7A5B"
        strokeWidth={0.7}
        style={{ animationDelay: "0.6s" }}
      />
      <path
        className="jb-stroke"
        d="M700 70 C 760 20, 860 40, 830 110 C 810 150, 740 140, 760 100"
        stroke="#1B1A1F"
        strokeWidth={0.6}
        style={{ animationDelay: "0.9s" }}
      />
      <path
        className="jb-stroke"
        d="M960 300 C 1020 230, 1100 250, 1130 200"
        stroke="#A3172F"
        strokeWidth={1.4}
        style={{ animationDelay: "1.2s" }}
      />
    </svg>
  );
}

export function CreditsStrokes() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 200"
      fill="none"
      strokeLinecap="round"
      className="jb-sway pointer-events-none absolute -right-10 bottom-[30px] w-[900px] opacity-70"
    >
      <path
        d="M20 160 C 300 60, 620 40, 900 90 S 1140 150, 1190 60"
        stroke="#1B1A1F"
        strokeWidth={0.6}
      />
      <path
        d="M80 180 C 360 100, 640 90, 940 130"
        stroke="#A3172F"
        strokeWidth={1.1}
      />
    </svg>
  );
}
