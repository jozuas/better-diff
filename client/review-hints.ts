import { hinted, keyed } from "./key-hints";
import type { Hint, InReview } from "./key-hints";
import { chordText } from "./keymap";
import type { Submits } from "./review-submits";

const enter = { key: "Enter" } as const;
const escape = { key: "Escape" } as const;

// What Enter does, if anything.
function entering(does: string | undefined, mac: boolean): Hint[] {
  return does === undefined ? [] : [{ keys: chordText(enter, mac), does }];
}

// What Escape does in what's open over the page, or in what it asks.
function leaving(does: string, mac: boolean): Hint {
  return { keys: chordText(escape, mac), does };
}

// The key that presses the review's second button, from anywhere in it, while that can be pressed.
function submittingOther({ second }: Submits, mac: boolean): Hint[] {
  return second === undefined ? [] : keyed("review", ["submitOther"], second, mac);
}

// What pressing a button of the review does, and Escape while it has focus, where that isn't what it does
// anywhere in the review, and where it is, if keys move focus on from it there.
export interface Pressed {
  does: string;
  leaves?: string | undefined;
  among?: "footer" | "notices" | undefined;
}

// What's over the review's message, and under it, if anything keys move to is.
interface Beside {
  over: string | undefined;
  under: string | undefined;
}

// The keys that work with focus in each place of the review but what it lists, as hintsIn has the panel's.
export const hintsInReview = {
  // Those that press its first button, and its second, from anywhere in it, by what each says.
  submits: (submits: Submits, mac: boolean): Hint[] => [
    ...(submits.first === undefined ? [] : keyed("review", ["submit"], submits.first, mac)),
    ...submittingOther(submits, mac),
  ],
  // Its message, whose Enter presses the first.
  message: (submits: Submits, { over, under }: Beside, mac: boolean): Hint[] => [
    ...entering(submits.first, mac),
    ...submittingOther(submits, mac),
    { keys: chordText({ ...enter, shift: true }, mac), does: "New line" },
    ...(under === undefined ? [] : keyed("message", ["intoList"], under, mac)),
    ...(over === undefined ? [] : keyed("message", ["intoNotices"], over, mac)),
    leaving("Close", mac),
  ],
  // Its verdict, by the same, and what's under that.
  verdict: (submits: Submits, under: string | undefined, mac: boolean): Hint[] => [
    ...entering(submits.first, mac),
    ...submittingOther(submits, mac),
    ...keyed("verdict", ["previousVerdict", "nextVerdict"], "Choose", mac),
    ...(under === undefined ? [] : keyed("verdict", ["down"], under, mac)),
    ...keyed("verdict", ["up"], "Message", mac),
    leaving("Close", mac),
  ],
  // One of its buttons, or a link in it, with the keys that press its first button and its second, but for
  // the one it is.
  button: ({ does, leaves, among }: Pressed, review: InReview, mac: boolean): Hint[] => [
    ...entering(does, mac),
    ...review.submits.filter((submit) => submit.does !== does),
    ...(among === undefined ? [] : hinted(among, ["down", "up"], "Move", mac)),
    leaving(leaves ?? review.leaves, mac),
  ],
  // The question asked before it's posted, by what the button that answers it says.
  question: (answers: string, mac: boolean): Hint[] => [
    ...entering(answers, mac),
    leaving("Cancel", mac),
  ],
  // The menu of agents to send it to.
  agentMenu: (mac: boolean): Hint[] => [
    ...entering("Send", mac),
    ...keyed("menu", ["down", "up"], "Move", mac),
    leaving("Close", mac),
  ],
};
