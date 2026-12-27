import { bodyOf } from "../shared/review";
import type { TextLook } from "./actions";
import type { EditorSaid } from "./review-text";

// What's being written of a comment or a reply: what it said as it was kept, where it's one that's
// edited rather than new, and what's written of it now.
export interface Draft {
  kept: string | undefined;
  text: string;
}

// Whether leaving it loses any of the user's words: it says something, and not what's kept.
export function losesWords({ kept, text }: Draft): boolean {
  const body = bodyOf(text);

  return body !== undefined && (kept === undefined || body !== bodyOf(kept));
}

// Where a comment or a reply is written: what's written of it, which is kept apart from its box, as
// that goes while its line or its thread shows nowhere, and comes back with it, whether it asks
// whether to discard it, which writing more takes back, and what leaves it, or where that loses
// words, first has it ask.
export interface DraftBox {
  written: () => string;
  onWrite: (text: string) => void;
  asks: boolean;
  onCancel: () => void;
}

// What its box says: what the button that saves it says, and the one that leaves it, by what it's
// called, and how it looks, which asks first once it's pressed where that `asks`.
export interface DraftSaid {
  saves: string;
  leaves: LeavesSaid;
}

interface LeavesSaid {
  label: string;
  name: string;
  look: TextLook;
}

// What the button that leaves a draft says, as given, but once it asks whether to discard it.
export function leavesSaid(asks: boolean, said: LeavesSaid): LeavesSaid {
  const discard = "Discard draft?";

  return asks ? { label: discard, name: discard, look: "armed" } : said;
}

export function draftSaid(said: EditorSaid, { kept }: Draft, asks: boolean): DraftSaid {
  return {
    saves: kept === undefined ? said.button : "Save",
    leaves: leavesSaid(asks, { label: "Cancel", name: said.cancel, look: "plain" }),
  };
}
