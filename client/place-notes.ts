import { createContext } from "react";

import type { CommentPlace } from "../shared/posting";
import { isOnSameLine } from "./being-written";
import { forAnother } from "./comment-pulls";
import type { Editing, ReviewComment } from "./comments";
import { goesToAgent, placeNote } from "./place-said";
import { goneSaid } from "./review-text";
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

// What there is to say of one that goes there: on the viewer's own pull request, that it goes to an agent
// first, though it can be posted, as the review's buttons say that there.
function noteOf(at: CommentPlace | undefined, isOwn: boolean): Note | undefined {
  const said = placeNote(at, isOwn) ?? (isOwn && at?.kind === "postable" ? goesToAgent : undefined);

  return said === undefined ? undefined : { said, isWarning: false };
}

// Whether where that one goes is asked: while it's written, once what tells its line's place is known, as
// where it goes is told by that.
export function isAsked(last: Editing | undefined, writing: Editing | undefined): boolean {
  return last === writing && last?.target.anchor?.nearby !== undefined;
}

// What there is to say of it in the box of the comment being written: of one whose line is gone, that
// too, as the review only says so of a comment whose box doesn't show.
function writtenNote(at: CommentPlace | undefined, isOwn: boolean): Note | undefined {
  return at?.kind === "not" && at.why === "gone"
    ? { said: goneSaid, isWarning: false, isAll: true }
    : noteOf(at, isOwn);
}

// What's said of one that's for another pull request than the one with the page, if it is.
function elsewhere(
  comment: Pick<ReviewComment, "pullRequest"> | undefined,
  page: string | undefined,
): Note | undefined {
  const said = forAnother(comment, page);

  return said === undefined ? undefined : { said, isWarning: false, isAll: true };
}

// What's known of where comments go.
interface Placed {
  // The branch's pull request, by its page, if it has one, and whether it's the viewer's own, once it's read.
  page: string | undefined;
  isOwn: boolean | undefined;
  // Those pending, and where those for that one go.
  comments: readonly ReviewComment[];
  places: Places;
  // The new comment written last, and where it goes.
  last: Pick<Editing, "target"> | undefined;
  started: Places;
  // The one being written, if one is.
  writing: Pick<Editing, "id" | "pullRequest"> | undefined;
}

// The same, of those that are on the branch's pull request, once it's read whose that is.
function notesHere({
  isOwn,
  comments,
  places,
  last,
  started,
  writing,
}: Omit<Placed, "page" | "isOwn"> & { isOwn: boolean }): PlaceNotes {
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
      const note = noteOf(at, isOwn);

      return note === undefined ? [] : [[id, note] as const];
    }),
  );

  const at = writing?.id === undefined ? startedAt : goes.get(writing.id);

  return { pending, written: writing && writtenNote(at, isOwn) };
}

const nothingSaid: PlaceNotes = { pending: new Map(), written: undefined };

// What there is to say of those pending, by where they go, or as one's just been written, by where it
// did as it was, and of the one being written, by where it does, or for an edit, where the one it's of
// does: or that one's for another pull request than the branch has.
export function placeNotes({ page, isOwn, ...placed }: Placed): PlaceNotes {
  const { comments, writing } = placed;
  const { pending, written } = isOwn === undefined ? nothingSaid : notesHere({ isOwn, ...placed });
  const edited = comments.find(({ id }) => id === writing?.id);

  const others = comments.flatMap((comment) => {
    const note = elsewhere(comment, page);

    return note === undefined ? [] : [[comment.id, note] as const];
  });

  return {
    pending: new Map([...pending, ...others]),
    written: elsewhere(edited ?? writing, page) ?? written,
  };
}

// The panel's, around what shows comments under their lines.
// Stryker disable next-line ObjectLiteral: what shows elsewhere reads only what's written, and reads nothing there either way.
export const PlaceNotesContext = createContext(nothingSaid);
