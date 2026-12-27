import { isInItsBox, startedFrom } from "./being-written";
import type { BeingWritten, Held, Placed } from "./being-written";
import type { DraftStore } from "./draft-store";
import type { KeyboardFocus } from "./focus";
import type { FileInto } from "./focus-into";
import type { ReviewKeys } from "./review-keys";

type Focus = Pick<KeyboardFocus, "stayOnComment" | "backToComment" | "toComment" | "toSidebar">;

// Where what's being written shows, or a comment or a thread, as moving focus to it finds it.
export interface DraftPlace {
  // The file whose diff shows it, if one that's listed does, or likely does, while it's still being read
  // which does, and what opens it.
  fileOf: (placed: Placed) => FileInto | undefined;
  isReading: (placed: Placed) => boolean;
  onOpen: (file: FileInto) => void;
  // What closes the review, and shows the pull request's tab.
  keys: Pick<ReviewKeys, "close">;
  onPull: () => void;
}

// What goes on with what's being written, if anything is, in its box, from the review, which closes: in
// its file, once that's open, or in the pull request's tab, once that shows.
export function goingOn(
  focus: Focus,
  { now }: Pick<DraftStore, "now">,
  place: () => DraftPlace,
): () => void {
  return () => {
    const { writing } = now();

    if (writing === undefined) {
      return;
    }

    const { fileOf, onOpen, keys, onPull } = place();
    const file = fileOf(writing);

    keys.close();

    setTimeout(() => {
      if (focus.stayOnComment("draft")) {
        return;
      }

      if (writing.where === "list") {
        onPull();
        focus.toSidebar("draft", "pull");
      } else if (file !== undefined) {
        focus.toComment("draft", file, () => {
          onOpen(file);
        });
      }
    }, 0);
  };
}

// What starts writing one, with focus in its box, and sets aside what's written of another, where that
// would be lost.
export function starting(
  focus: Pick<Focus, "stayOnComment" | "backToComment">,
  { now, put }: Pick<DraftStore, "now" | "put">,
  onAside: (held: Held) => void,
): (next: BeingWritten) => void {
  return (next) => {
    const held = now();
    const { draft, aside } = startedFrom(held, next);

    put(draft);

    if (aside !== undefined) {
      onAside(aside);
    }

    if (isInItsBox(held.writing, next)) {
      focus.stayOnComment("draft");
    } else {
      focus.backToComment("draft");
    }
  };
}
