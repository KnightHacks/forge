export function HeroStrokes() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 520"
      fill="none"
      strokeLinecap="round"
      className="jb-sway -left-15 top-15 w-175 sm:w-325 pointer-events-none absolute"
    >
      <path
        className="jb-stroke stroke-(--jb-ink)"
        d="M40 420 C 220 260, 380 120, 600 130 S 980 260, 1180 90"
        strokeWidth={0.9}
      />
      <path
        className="jb-stroke stroke-(--jb-ink)"
        d="M80 450 C 260 320, 430 200, 640 210 S 990 330, 1170 170"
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
        className="jb-stroke stroke-(--jb-ink)"
        d="M700 70 C 760 20, 860 40, 830 110 C 810 150, 740 140, 760 100"
        strokeWidth={0.6}
        style={{ animationDelay: "0.9s" }}
      />
      <path
        className="jb-stroke stroke-(--jb-red)"
        d="M960 300 C 1020 230, 1100 250, 1130 200"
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
      className="jb-sway bottom-7.5 w-225 pointer-events-none absolute -right-10 opacity-70"
    >
      <path
        className="stroke-(--jb-ink)"
        d="M20 160 C 300 60, 620 40, 900 90 S 1140 150, 1190 60"
        strokeWidth={0.6}
      />
      <path
        className="stroke-(--jb-red)"
        d="M80 180 C 360 100, 640 90, 940 130"
        strokeWidth={1.1}
      />
    </svg>
  );
}
