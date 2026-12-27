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

// What its box says: what the button that saves it says, and the one that leaves it, by what it's
// called, and how it looks, which asks first once it's pressed where that `asks`.
export interface DraftSaid {
  saves: string;
  leaves: { label: string; name: string; look: TextLook };
}

export function draftSaid(said: EditorSaid, { kept }: Draft, asks: boolean): DraftSaid {
  const discard = "Discard draft?";

  return {
    saves: kept === undefined ? said.button : "Save",
    leaves: asks
      ? { label: discard, name: discard, look: "armed" }
      : { label: "Cancel", name: said.cancel, look: "plain" },
  };
}
