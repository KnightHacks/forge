const PETALS = [
  { width: 13, left: "6%", duration: 32, delay: -4, fill: "jb-pt1" },
  { width: 10, left: "15%", duration: 38, delay: -20, fill: "jb-pt2" },
  { width: 15, left: "24%", duration: 30, delay: -11, fill: "jb-pt1" },
  { width: 9, left: "33%", duration: 40, delay: -27, fill: "jb-pt3" },
  { width: 12, left: "44%", duration: 34, delay: -6, fill: "jb-pt2" },
  { width: 16, left: "52%", duration: 29, delay: -17, fill: "jb-pt1" },
  { width: 10, left: "61%", duration: 37, delay: -31, fill: "jb-pt3" },
  { width: 13, left: "70%", duration: 33, delay: -9, fill: "jb-pt1" },
  { width: 11, left: "78%", duration: 39, delay: -24, fill: "jb-pt2" },
  { width: 14, left: "86%", duration: 31, delay: -14, fill: "jb-pt3" },
  { width: 9, left: "93%", duration: 36, delay: -2, fill: "jb-pt1" },
  { width: 12, left: "98%", duration: 35, delay: -29, fill: "jb-pt2" },
];

export function Petals() {
  return (
    <>
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <linearGradient id="jb-pt1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#D2445C" />
            <stop offset="1" stopColor="#9A1830" />
          </linearGradient>
          <linearGradient id="jb-pt2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#C02A43" />
            <stop offset="1" stopColor="#7E1024" />
          </linearGradient>
          <linearGradient id="jb-pt3" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E06A7E" />
            <stop offset="1" stopColor="#A3172F" />
          </linearGradient>
        </defs>
      </svg>
      {PETALS.map((petal) => (
        <svg
          key={petal.left}
          aria-hidden="true"
          viewBox="0 0 20 32"
          className="jb-petal"
          style={{
            width: petal.width,
            left: petal.left,
            animationDuration: `${petal.duration}s`,
            animationDelay: `${petal.delay}s`,
          }}
        >
          <g>
            <path
              d="M10 2l1.6 2.6C17 8 18.5 20 10 30 1.5 20 3 8 8.4 4.6z"
              fill={`url(#${petal.fill})`}
            />
          </g>
        </svg>
      ))}
    </>
  );
}
