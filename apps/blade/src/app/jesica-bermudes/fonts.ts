import { Cinzel, Cormorant_Garamond } from "next/font/google";

export const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400"],
  style: ["normal", "italic"],
});

export const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const cap = `${cinzel.className} text-[11px] uppercase tracking-[0.28em]`;
