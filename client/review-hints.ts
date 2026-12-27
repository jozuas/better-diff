import { keyed } from "./key-hints";
import type { Hint } from "./key-hints";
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

// What pressing a button of the review does, and Escape while it has focus, and whether it's in its footer,
// from which a key moves focus up.
export interface Pressed {
  does: string;
  leaves: string;
  movesUp: boolean;
}

// The keys that work with focus in each place of the review but what it lists, as hintsIn has the panel's.
export const hintsInReview = {
  // Those that press its first button, and its second, from anywhere in it, by what each says.
  submits: (submits: Submits, mac: boolean): Hint[] => [
    ...(submits.first === undefined ? [] : keyed("review", ["submit"], submits.first, mac)),
    ...submittingOther(submits, mac),
  ],
  // Its message, whose Enter presses the first, and what's under it, if anything keys move to is.
  message: (submits: Submits, under: string | undefined, mac: boolean): Hint[] => [
    ...entering(submits.first, mac),
    ...submittingOther(submits, mac),
    { keys: chordText({ ...enter, shift: true }, mac), does: "New line" },
    ...(under === undefined ? [] : keyed("message", ["intoList"], under, mac)),
    leaving("Close", mac),
  ],
  // Its verdict, by the same.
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
  button: ({ does, leaves, movesUp }: Pressed, submits: readonly Hint[], mac: boolean): Hint[] => [
    ...entering(does, mac),
    ...submits.filter((submit) => submit.does !== does),
    ...(movesUp ? keyed("footer", ["up"], "Move", mac) : []),
    leaving(leaves, mac),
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
