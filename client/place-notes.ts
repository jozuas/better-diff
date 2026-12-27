import { createContext } from "react";

import type { CommentPlace } from "../shared/posting";
import { isOnSameLine } from "./being-written";
import type { Editing, ReviewComment } from "./comments";
import { placeNote } from "./posting-said";
import type { Note } from "./review-text";

// Where each of some comments goes on the pull request, by its ID, once that's known: null while the
// pull request's commits aren't here.
type Places = readonly (readonly [number, CommentPlace])[] | null | undefined;

// What there is to say, with the comments under their lines, of where they go on the branch's pull
// request, as the review says it.
export interface PlaceNotes {
  // Of those pending, by their IDs.
  pending: ReadonlyMap<number, Note>;
  // Of the one being written.
  written: Note | undefined;
}

// The new comment being written, or once it isn't, the last one that was.
export function lastStarted(
  last: Editing | undefined,
  writing: Editing | undefined,
): Editing | undefined {
  return writing === undefined || writing.id !== undefined ? last : writing;
}

// That comment, as one pending on its lines is asked about, the same whatever's written of it.
export function startedOf(last: Pick<Editing, "target"> | undefined): ReviewComment[] {
  return last === undefined ? [] : [{ ...last.target, id: 1, body: "" }];
}

function noteOf(at: CommentPlace | undefined): Note | undefined {
  const said = placeNote(at);

  return said === undefined ? undefined : { said, isWarning: false };
}

// What's known of where comments go.
interface Placed {
  // Those pending, and where they go.
  comments: readonly ReviewComment[];
  places: Places;
  // The new comment written last, and where it goes.
  last: Pick<Editing, "target"> | undefined;
  started: Places;
  // The one being written, if one is.
  writing: Pick<Editing, "id"> | undefined;
}

// What there is to say of those pending, by where they go, or as one's just been written, by where it
// did as it was, and of the one being written, by where it does, or for an edit, where the one it's of
// does.
export function placeNotes({ comments, places, last, started, writing }: Placed): PlaceNotes {
  const known = new Map(places);
  const [first] = started ?? [];
  const startedAt = first?.[1];

  const pending = new Map(
    comments.flatMap((comment) => {
      const isLast = last !== undefined && isOnSameLine(comment, last.target);
      const note = noteOf(known.get(comment.id) ?? (isLast ? startedAt : undefined));

      return note === undefined ? [] : [[comment.id, note] as const];
    }),
  );

  function writtenNote({ id }: Pick<Editing, "id">): Note | undefined {
    return id === undefined ? noteOf(startedAt) : pending.get(id);
  }

  return { pending, written: writing && writtenNote(writing) };
}

// The panel's, around what shows comments under their lines.
export const PlaceNotesContext = createContext<PlaceNotes>({
  pending: new Map(),
  written: undefined,
});
