import type { Review, ReviewChange } from "../shared/review";
import { toastOptions } from "./posting-told";
import type { Heard } from "./writing";

// What a toast says, and how it shows.
interface Toasted {
  said: string;
  options: ReturnType<typeof toastOptions>;
}

function toasted(said: string): Toasted {
  return { said, options: toastOptions({ severity: "warning", toast: said }) };
}

// What toasts say as a view's told of the workspace, of the changes it made, or that one before it on the
// device left, that came late, where that's news: that its message is beside the review's.
export function lateSaid({ before, now, changes }: Heard<Review, ReviewChange>): Toasted[] {
  const known = new Set(before.late?.map(({ text }) => text));
  const typed = new Set(changes.flatMap((each) => (each.kind === "message" ? [each.text] : [])));
  const isLate = now.late?.some(({ text }) => typed.has(text) && !known.has(text)) === true;

  return isLate
    ? [toasted("Your message is kept under the review's: another was written meanwhile.")]
    : [];
}

// That those that came late aren't part of the review as it goes, where there's any.
export function lateNote(hasLate: boolean): string[] {
  return hasLate ? ["What's also written in another window isn't part of it"] : [];
}
