import { keyed } from "./key-hints";
import type { Hint } from "./key-hints";
import { chordText } from "./keymap";

const enter = { key: "Enter" } as const;
const escape = { key: "Escape" } as const;

// What Enter does in the review's message, or on its verdict, by what its first button says, if it can be
// pressed.
function submitting(does: string | undefined, mac: boolean): Hint[] {
  return does === undefined ? [] : [{ keys: chordText(enter, mac), does }];
}

// What Escape does in what's open over the page, or in what it asks.
function leaving(does: string, mac: boolean): Hint {
  return { keys: chordText(escape, mac), does };
}

// The keys that work with focus in each place of the review but what it lists, as hintsIn has the panel's.
export const hintsInReview = {
  // Its message, by what its first button says, and what's under it, if anything keys move to is.
  message: (submits: string | undefined, under: string | undefined, mac: boolean): Hint[] => [
    ...submitting(submits, mac),
    { keys: chordText({ ...enter, shift: true }, mac), does: "New line" },
    ...(under === undefined ? [] : keyed("message", ["intoList"], under, mac)),
    leaving("Close", mac),
  ],
  // Its verdict, by the same.
  verdict: (submits: string | undefined, under: string | undefined, mac: boolean): Hint[] => [
    ...submitting(submits, mac),
    ...keyed("verdict", ["previousVerdict", "nextVerdict"], "Choose", mac),
    ...(under === undefined ? [] : keyed("verdict", ["down"], under, mac)),
    ...keyed("verdict", ["up"], "Message", mac),
    leaving("Close", mac),
  ],
  // The question asked before it's posted, by what the button that answers it says.
  postQuestion: (answers: string, mac: boolean): Hint[] => [
    ...submitting(answers, mac),
    leaving("Cancel", mac),
  ],
  // The menu of agents to send it to.
  agentMenu: (mac: boolean): Hint[] => [
    ...submitting("Send", mac),
    ...keyed("menu", ["down", "up"], "Move", mac),
    leaving("Close", mac),
  ],
};
