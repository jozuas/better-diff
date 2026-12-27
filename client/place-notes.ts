import { createContext } from "react";

import type { CommentPlace } from "../shared/posting";
import type { ThreadsRead } from "../shared/pull-threads";
import { isOnSameLine } from "./being-written";
import type { Editing, ReviewComment } from "./comments";
import { placeNote } from "./posting-said";
import { goneSaid } from "./review-text";
import type { Note } from "./review-text";

// Where each of some comments goes on the pull request, by its ID, once that's known: null while the
// pull request's commits aren't here.
type Places = readonly (readonly [number, CommentPlace])[] | null | undefined;

// What there is to say, with the comments under their lines, of where they go on the branch's pull
// request, as the review says it, where that's someone else's.
export interface PlaceNotes {
  // Of those pending, by their IDs.
  pending: ReadonlyMap<number, Note>;
  // Of the one being written.
  written: Note | undefined;
}

// The pull request that comments say where they go on, once it's read: someone else's, as a review of
// the viewer's own goes to an agent first, so that only the review says there what can't be posted.
export function notedOn(read: ThreadsRead | undefined): ThreadsRead | undefined {
  return read?.isOwn === false ? read : undefined;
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

// What there is to say of it in the box of the comment being written: of one whose line is gone, that
// too, as the review only says so of a comment whose box doesn't show.
function writtenNote(at: CommentPlace | undefined): Note | undefined {
  return at?.kind === "not" && at.why === "gone"
    ? { said: goneSaid, isWarning: false }
    : noteOf(at);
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

  const goes = new Map(
    comments.map((comment) => {
      const isLast = last !== undefined && isOnSameLine(comment, last.target);

      return [comment.id, known.get(comment.id) ?? (isLast ? startedAt : undefined)];
    }),
  );

  const pending = new Map(
    [...goes].flatMap(([id, at]) => {
      const note = noteOf(at);

      return note === undefined ? [] : [[id, note] as const];
    }),
  );

  const at = writing?.id === undefined ? startedAt : goes.get(writing.id);

  return { pending, written: writing && writtenNote(at) };
}

// The panel's, around what shows comments under their lines.
export const PlaceNotesContext = createContext<PlaceNotes>({
  pending: new Map(),
  written: undefined,
});
