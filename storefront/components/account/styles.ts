// Small enough for the shell's menu drawer, which every shop route loads: no imports.

/** The boards' text link (`wf-link`): the text's own colour, underlined 3 px below. */
export const TEXT_LINK =
  "underline underline-offset-3 outline-none hover:decoration-2 focus-visible:focus-ring";

/** A hard navigation after sign-in, registration or sign-out (spec 05 section 3, spec 00 rule 18). */
export function navigate(next: string): void {
  window.location.assign(next);
}
