import { bodyOf } from "../shared/review";
import type { TextLook } from "./actions";
import { editorKey, isComposing } from "./comments";
import type { TypedKey } from "./comments";
import { commandOf } from "./keymap";
import type { CommandIn, Keys } from "./keymap";
import type { EditorSaid } from "./review-text";

// What's being written of a comment or a reply: what it said as it was kept, where it's one that's
// edited rather than new, and whether that isn't finished, so that saving it adds it to the review, as it
// does a new one, and what's written of it now.
export interface Draft {
  kept: string | undefined;
  isUnfinished?: boolean | undefined;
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

// What a press of what leaves a draft comes to: it's left, or asks first, as that loses words, or once
// it asks, nothing, where the press doesn't answer it, as a key's doesn't until it can have been read.
export function leavingDraft(
  draft: Draft,
  asks: boolean,
  answers: boolean,
): "leaves" | "asks" | "nothing" {
  if (!losesWords(draft)) {
    return "leaves";
  }

  if (!asks) {
    return "asks";
  }

  return answers ? "leaves" : "nothing";
}

type Save = (text: string) => void;

// Another way to save a reply than with what's chosen of its thread already: so that it resolves that
// once it's posted, or doesn't any more, as the key's command does it.
export interface SavesOtherwise {
  command: CommandIn<"reply">;
  save: Save;
}

// What its box says: what the button that saves it says, and the one that saves a reply otherwise, where
// there's one, and the one that leaves it, by what it's called, and how it looks, which asks first once
// it's pressed where that `asks`.
export interface DraftSaid {
  saves: string;
  otherwise: (SavesOtherwise & { does: string }) | undefined;
  leaves: LeavesSaid;
}

interface LeavesSaid {
  label: string;
  name: string;
  look: TextLook;
}

// What the button that leaves a draft says, as given, but once it asks whether to discard it.
function leavesSaid(asks: boolean, said: LeavesSaid): LeavesSaid {
  const discard = "Discard draft?";

  return asks ? { label: discard, name: discard, look: "armed" } : said;
}

interface Saves {
  plainly: Save;
  otherwise: SavesOtherwise | undefined;
  // Whether it says anything.
  saveable: boolean;
}

// The key pressed while a draft's written, if it's one of those that save it, and what it has do that,
// if anything: the other way for that one's own, and else what plainly does, but for the key that has a
// reply not resolve its thread any more, which does nothing to any other.
export function savedBy(
  typed: TypedKey & Keys,
  mac: boolean,
  { plainly, otherwise, saveable }: Saves,
): { save: Save | undefined } | undefined {
  const command = isComposing(typed) ? undefined : commandOf("reply", typed, mac);

  if (command === undefined && editorKey(typed) !== "save") {
    return undefined;
  }

  const save = command === "saveUnresolving" ? undefined : plainly;
  const saves = command !== undefined && command === otherwise?.command ? otherwise.save : save;

  return { save: saveable ? saves : undefined };
}

// Whether what's saved by that is a reply that resolves its thread once it's posted: the other way, where
// it's to, or plainly, where only the other way isn't to.
export function resolvesOnce(save: Save, otherwise: SavesOtherwise | undefined): boolean {
  return (
    otherwise !== undefined &&
    (save === otherwise.save) === (otherwise.command === "saveAndResolve")
  );
}

// What the button says that saves a reply so, a new one, or an edit.
const otherwiseSaid: Record<SavesOtherwise["command"], (isNew: boolean) => string> = {
  saveAndResolve: (isNew) => (isNew ? "Reply and resolve" : "Save and resolve"),
  saveUnresolving: () => "Save, don't resolve",
};

export function draftSaid(
  said: EditorSaid,
  { kept, isUnfinished }: Draft,
  asks: boolean,
  otherwise: SavesOtherwise | undefined,
): DraftSaid {
  const isNew = kept === undefined || isUnfinished === true;

  return {
    saves: isNew ? said.button : "Save",
    otherwise: otherwise && { ...otherwise, does: otherwiseSaid[otherwise.command](isNew) },
    leaves: leavesSaid(asks, { label: "Cancel", name: said.cancel, look: "plain" }),
  };
}
