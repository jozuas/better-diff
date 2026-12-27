import type { PullThread, ThreadComment } from "../shared/pull-threads";

// How many comments a thread shows without leaving out any, and how many of its last a longer one does.
const mostShown = 5;
const lastShown = 2;

// What a thread shows of its comments: those before the ones it leaves out, which are none in one that
// isn't long, and those after them.
export interface CommentsShown {
  before: readonly ThreadComment[];
  between: readonly ThreadComment[];
  after: readonly ThreadComment[];
}

// The thread's comments, but where it's long, those between its first and its last ones, unless they've
// been unfolded, by what has, by its ID, theirs the thread's, or undefined where nothing's folded.
export function commentsShown(
  { id, comments }: Pick<PullThread, "id" | "comments">,
  unfolded?: ReadonlySet<string>,
): CommentsShown {
  return comments.length <= mostShown || unfolded === undefined || unfolded.has(id)
    ? { before: comments, between: [], after: [] }
    : {
        before: comments.slice(0, 1),
        between: comments.slice(1, -lastShown),
        after: comments.slice(-lastShown),
      };
}

// What the button that shows those left out says, and how many of them are new.
export function betweenSaid(
  { between }: Pick<CommentsShown, "between">,
  fresh: readonly ThreadComment[],
): string {
  const count = between.filter((comment) => fresh.includes(comment)).length;
  const label = `Show ${between.length} more comments`;

  return count === 0 ? label : `${label}, ${count} new`;
}

// How many lines of a long comment show, and how many more one can have that shows whole, as what shows
// the rest takes room itself.
const linesShown = 12;
const linesSpared = 3;

// How much of a comment shows: how tall it is at most, or undefined for all of it, and whether that
// cuts it short.
interface Cut {
  maxHeight: number | undefined;
  isCut: boolean;
}

// The same, given how tall all of it is, once that's known, how tall a line is, and whether it's to show
// whole. Until it's known how tall it is, it shows no more than what might be cut.
export function cutTo(height: number | undefined, line: number, isWhole: boolean): Cut {
  const most = (linesShown + linesSpared) * line;

  if (isWhole) {
    return { maxHeight: undefined, isCut: false };
  }

  if (height === undefined) {
    return { maxHeight: most, isCut: false };
  }

  return height > most
    ? { maxHeight: linesShown * line, isCut: true }
    : { maxHeight: undefined, isCut: false };
}

// Whether a comment shows whole, however long: once it's been unfolded, or as it's the last of the new.
export function showsWhole(
  comment: ThreadComment,
  fresh: readonly ThreadComment[],
  unfolded?: ReadonlySet<string>,
): boolean {
  return unfolded === undefined || unfolded.has(comment.id) || fresh.at(-1) === comment;
}

// All that can be unfolded of a thread, by its ID.
export function allOf({ id, comments }: Pick<PullThread, "id" | "comments">): string[] {
  return [id, ...comments.map((comment) => comment.id)];
}

// The IDs with one more, or without it, the same where that changes nothing.
export function withOne(ids: ReadonlySet<string>, id: string, has: boolean): ReadonlySet<string> {
  if (ids.has(id) === has) {
    return ids;
  }

  return new Set(has ? [...ids, id] : [...ids].filter((each) => each !== id));
}
