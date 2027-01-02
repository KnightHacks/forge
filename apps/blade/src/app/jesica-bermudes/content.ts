export interface Track {
  number: string;
  meta: string;
  title: string;
  subtitle?: string;
  body: string;
  tags?: string;
  link?: { label: string; href: string };
}

export const EXPERIENCE: Track[] = [
  {
    number: "01",
    meta: "Nov 2026 – Present",
    title: "Undergraduate Researcher",
    subtitle: "Knight Research Scholars · LLM Security & Embedded Systems",
    body: "Configured a trusted execution environment with OP-TEE, QEMU, and ARM TrustZone to research secure llama.cpp inference on embedded systems. Developed a Trusted Application in C that verifies model weights with cryptographic hashing before allowing inference.",
  },
  {
    number: "02",
    meta: "Aug – Dec 2026",
    title: "Front-End Developer & UI/UX Designer",
    subtitle: "Eisai Studio · Client Project · Orlando",
    body: "Designed the UI/UX in Figma with the business owners. Built an accessible React + TypeScript staff admin dashboard for menu management and AWS S3 image uploads, with Vitest tests and lazy loading that cut the main bundle by 11%.",
  },
  {
    number: "03",
    meta: "Aug 2022 – Dec 2024",
    title: "Shift Lead",
    subtitle: "Jade Tea House · Davie",
    body: "Led shifts of up to five through peaks of 300+ orders a day, and planned daily prep around stock, waste, and expiration, which later inspired BubbleFlow.",
  },
];

export const WORKS: Track[] = [
  {
    number: "04",
    meta: "Django · Postgres · React",
    title: "BubbleFlow",
    body: "Full-stack inventory and production system for boba shops. It uses an append-only PostgreSQL ledger with row-level locks and FEFO allocation (in a stress test of 200 concurrent orders for 100 servings, exactly 100 succeeded), plus a prep recommender that sizes batches from same-hour sales, stock, and a safety buffer.",
    link: {
      label: "Live demo",
      href: "https://bubbleflow-v2.vercel.app/login",
    },
  },
  {
    number: "05",
    meta: "Gator Hack V · Top 10",
    title: "Parallax",
    body: "Co-built a prompt-injection defense that finds instructions hidden from humans in web pages, Gmail, PDFs, and Word files. Fine-tuned a Gemma 3 1B verifier (94.4% recall at 4.7% FPR), cut false alarms on 243 real pages from 139 to 2, and brought worst-case scans from 70s to under 1s. Built the Chrome extension and an MCP gateway.",
    tags: "Python · PyTorch · Transformers · JavaScript · MCP",
    link: {
      label: "Devpost & demo video",
      href: "https://devpost.com/software/parallax-5dyewz",
    },
  },
  {
    number: "06",
    meta: "C · POSIX · TCP",
    title: "SocketFlow",
    body: "Single-threaded, event-driven HTTP and WebSocket server written in C, using non-blocking sockets and poll(), with per-connection state machines, an incremental HTTP/1.1 parser, and WebSocket framing with ping/pong and graceful close.",
  },
];

export const INTERLUDE: Track[] = [
  {
    number: "07",
    meta: "Aug 2026 – Present",
    title: "Project Team Lead, Smart Meal Planner",
    subtitle: "Girls Who Code at UCF",
    body: "Lead a team of three on a photo-to-recipe app: defining MVP scope, running code reviews, and building the FastAPI backend with Gemini Vision and Spoonacular.",
    link: {
      label: "Devpost & demo video",
      href: "https://devpost.com/software/smart-meal-planner-r5gj0i",
    },
  },
  {
    number: "08",
    meta: "Expected Dec 2027",
    title: "University of Central Florida",
    subtitle: "B.S. Computer Science · Minor in Mathematics",
    body: "GPA 3.3 · Dean’s List, Spring 2026. Coursework: OOP, DSA, System Software, Linear Algebra, Machine Learning.",
  },
];

export const CREDITS = [
  {
    label: "Languages",
    value: "Python, C, TypeScript, JavaScript, SQL, Java",
  },
  {
    label: "Frameworks & Libraries",
    value:
      "Django/DRF, FastAPI, React, Node.js, Express.js, PyTorch, Transformers, Tailwind CSS",
  },
  {
    label: "Databases & Tools",
    value: "PostgreSQL, MongoDB, Git, Vitest, AWS S3, MCP",
  },
  {
    label: "Systems & Security",
    value: "OP-TEE, ARM TrustZone, QEMU, llama.cpp, Linux, POSIX Sockets",
  },
  {
    label: "Certification",
    value: "AWS Academy Cloud Security Foundations",
  },
];

export const NAV_LINKS = [
  { label: "Experience", href: "#experience" },
  { label: "Works", href: "#works" },
  { label: "Credits", href: "#credits" },
];

export const PROFILE_LINKS = [
  { label: "GitHub", href: "https://github.com/cherriuu" },
  { label: "LinkedIn", href: "https://linkedin.com/in/jesica-bermudes" },
  { label: "Portfolio", href: "https://jesicabermudes.com" },
];

export const EMAIL = "jesica.bermudes11@gmail.com";
