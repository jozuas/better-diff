import { isInItsBox, startedFrom } from "./being-written";
import type { BeingWritten, DraftList, Held } from "./being-written";
import type { DraftStore } from "./draft-store";
import type { KeyboardFocus } from "./focus";
import type { FileInto } from "./focus-into";
import type { ReviewKeys } from "./review-keys";

type Focus = Pick<KeyboardFocus, "stayOnComment" | "backToComment" | "toComment" | "toSidebar">;

type Store = Pick<DraftStore, "now" | "put">;

// Where what's being written shows, as moving focus to it finds it.
export interface DraftPlace {
  // The file whose diff shows what's written, if one that's listed does, or likely does, while it's
  // still being read which does, and what opens it.
  fileOf: (writing: BeingWritten) => FileInto | undefined;
  isReading: (writing: BeingWritten) => boolean;
  onOpen: (file: FileInto) => void;
  // What lists it, if anything does, and what opens and closes the review, and shows the pull
  // request's tab.
  listOf: (writing: BeingWritten) => DraftList | undefined;
  keys: Pick<ReviewKeys, "open" | "close">;
  onPull: () => void;
}

// What's being written, once it's written where it's listed.
function inList(writing: BeingWritten): BeingWritten {
  return { ...writing, where: "list" };
}

// Whether it's written in the review, which lists an edit of a comment, and one of a reply that's
// written there rather than in the pull request's tab.
function isInReview({ where }: BeingWritten, list: DraftList | undefined): boolean {
  return where === "review" || (where === "list" && list === "review");
}

// Moves focus to the box of what's being written, once the review is closed, where it isn't written
// in that: where it shows, or else under its line, in its file, though it was written in the review or
// the pull request's tab, as neither shows it, or where no diff shows its line, in the one of the two
// that lists it, or for a new comment, in the bar under the diff, once those show it.
function toDraft(focus: Focus, { put }: Store, place: DraftPlace, draft: Held): void {
  const { onOpen, keys, onPull } = place;
  const { writing } = draft;
  const file = place.fileOf(writing);
  const list = place.listOf(writing);

  const staysWhereItIs =
    writing.where === "review" ||
    file !== undefined ||
    list === undefined ||
    place.isReading(writing);

  const now = staysWhereItIs ? writing : inList(writing);

  put({ ...draft, writing: now });

  if (!isInReview(now, list)) {
    keys.close();
  }

  setTimeout(() => {
    if (focus.stayOnComment("draft")) {
      return;
    }

    if (file !== undefined) {
      put({ ...draft, writing: { ...writing, where: "line" } });
      focus.toComment("draft", file, () => {
        onOpen(file);
      });
    } else if (list === "review") {
      put({ ...draft, writing: inList(writing) });
      keys.open();
    } else if (list === "pull") {
      put({ ...draft, writing: inList(writing) });
      onPull();
      focus.toSidebar("draft", "pull");
    }
  }, 0);
}

// What goes on with what's being written, if anything is, with focus in its box.
export function goingOn(focus: Focus, store: Store, place: () => DraftPlace): () => void {
  return () => {
    const draft = store.now();

    if (draft.writing !== undefined) {
      toDraft(focus, store, place(), draft);
    }
  };
}

// What starts writing one, with focus in its box, and says whether it did. Where that would lose
// what's written of another, focus moves to that instead, which then asks whether to discard it.
export function starting(
  focus: Focus,
  store: Store,
  place: () => DraftPlace,
): (next: BeingWritten) => boolean {
  return (next) => {
    const from = store.now();
    const { writing } = from;
    const now = place();

    const isLost =
      writing !== undefined &&
      !now.isReading(writing) &&
      now.fileOf(writing) === undefined &&
      now.listOf(writing) === undefined;

    const draft = startedFrom(from, next, isLost);

    store.put(draft);

    if (draft.losing === "asked") {
      toDraft(focus, store, now, draft);

      return false;
    }

    if (isInItsBox(writing, next)) {
      focus.stayOnComment("draft");
    } else {
      focus.backToComment("draft");
    }

    return true;
  };
}
