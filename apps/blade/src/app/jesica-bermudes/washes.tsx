export function PaperGrain() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-45 mix-blend-multiply"
    >
      <filter id="jb-grain">
        <feTurbulence
          type="fractalNoise"
          baseFrequency={0.9}
          numOctaves={3}
          stitchTiles="stitch"
        />
        <feColorMatrix values="0 0 0 0 .1 0 0 0 0 .09 0 0 0 0 .1 0 0 0 .08 0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#jb-grain)" />
    </svg>
  );
}

export function HeroWash() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 900 700"
      className="jb-breathe pointer-events-none absolute -right-[180px] -top-[60px] w-[900px]"
    >
      <filter id="jb-wash">
        <feTurbulence
          type="fractalNoise"
          baseFrequency={0.011}
          numOctaves={4}
          seed={5}
        />
        <feDisplacementMap in="SourceGraphic" scale={150} />
        <feGaussianBlur stdDeviation={12} />
      </filter>
      <filter id="jb-speck">
        <feTurbulence
          type="fractalNoise"
          baseFrequency={0.6}
          numOctaves={2}
          seed={2}
          result="n"
        />
        <feColorMatrix
          in="n"
          values="0 0 0 0 .78 0 0 0 0 .2 0 0 0 0 .32 0 0 0 9 -5.4"
          result="dots"
        />
        <feComposite in="dots" in2="SourceGraphic" operator="in" />
      </filter>
      <g filter="url(#jb-wash)" opacity={0.7}>
        <ellipse cx="470" cy="330" rx="260" ry="200" fill="#F0CCD4" />
        <ellipse cx="640" cy="230" rx="140" ry="110" fill="#DDE3EC" />
        <ellipse cx="360" cy="460" rx="130" ry="80" fill="#EFE2C8" />
      </g>
      <g filter="url(#jb-speck)" opacity={0.55}>
        <ellipse cx="480" cy="340" rx="230" ry="170" fill="#000" />
      </g>
    </svg>
  );
}

export function WorksWash() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 600"
      className="jb-breathe pointer-events-none absolute -left-[220px] -top-10 w-[640px] opacity-60"
    >
      <filter id="jb-wash2">
        <feTurbulence
          type="fractalNoise"
          baseFrequency={0.013}
          numOctaves={4}
          seed={9}
        />
        <feDisplacementMap in="SourceGraphic" scale={130} />
        <feGaussianBlur stdDeviation={14} />
      </filter>
      <g filter="url(#jb-wash2)">
        <ellipse cx="400" cy="300" rx="220" ry="160" fill="#E8B4C0" />
        <ellipse cx="300" cy="230" rx="110" ry="80" fill="#DDE3EC" />
      </g>
    </svg>
  );
}
