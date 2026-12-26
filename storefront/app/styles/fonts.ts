import { Archivo, JetBrains_Mono } from "next/font/google";

// Spec 07, section 2. Self-hosted by next/font at build time; tokens.css maps the variables to
// font-sans and font-mono. Archivo keeps its width axis for the condensed headings.
//
// `subsets` names only what every page preloads. The stylesheet declares the others too, each with
// its unicode-range, so a page with a letter such as "ł" loads that file itself (#772).
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-archivo",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

/** The class names that declare the font variables; set on <html> by both root layouts. */
export const fontVariables = `${archivo.variable} ${jetbrainsMono.variable}`;
