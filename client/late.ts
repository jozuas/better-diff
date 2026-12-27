import type { Reply, ReplyChange } from "../shared/replies";
import type { Review, ReviewChange } from "../shared/review";
import { toastOptions } from "./posting-told";
import type { Toasted } from "./posting-told";
import type { Heard } from "./writing";

// What's said, in one toast, as one takes another's place.
function toasted(said: readonly string[]): Toasted[] {
  const all = [...new Set(said)].join(" ");

  return all === ""
    ? []
    : [{ said: all, options: toastOptions({ severity: "warning", toast: all }) }];
}

// Whether the message is beside the review's as it wasn't before, as it came late.
function isMessageLate({ before, now, changes }: Heard<Review, ReviewChange>): boolean {
  const known = new Set(before.late?.map(({ text }) => text));
  const typed = new Set(changes.flatMap((each) => (each.kind === "message" ? [each.text] : [])));

  return now.late?.some(({ text }) => typed.has(text) && !known.has(text)) === true;
}

type Edit = Pick<Extract<ReviewChange, { kind: "edit" }>, "id"> & { instead?: { id: number } };

interface HeardOf extends Heard<readonly { id: number }[], Edit> {
  // What they're of, and what becomes of one but that it's edited or posted.
  noun: string;
  gone: string;
  // The IDs of those posted.
  posted: ReadonlySet<number>;
}

// That each edit that came late is kept, and what had become by then of what it's of.
function editsSaid({ before, now, changes, noun, gone, posted }: HeardOf): string[] {
  const known = new Set(before.map(({ id }) => id));
  const pending = new Set(now.map(({ id }) => id));

  return changes.flatMap(({ id, instead }) => {
    if (instead === undefined || known.has(instead.id) || !pending.has(instead.id)) {
      return [];
    }

    const left = posted.has(id) ? "posted" : gone;
    const became = pending.has(id) ? "edited" : left;

    return [`Your edit is kept, unfinished: the ${noun} was ${became} meanwhile.`];
  });
}

function editsIn<Change extends { kind: string }>(
  changes: readonly Change[],
): Extract<Change, { kind: "edit" }>[] {
  return changes.filter((each): each is Extract<Change, { kind: "edit" }> => each.kind === "edit");
}

// What a toast says as a view's told of the workspace, of the changes it made, or that one before it on
// the device left, that came late, where that's news: that its message is beside the review's, or that its
// edit of a comment is kept apart from that, by the IDs of the comments posted.
export function lateSaid(
  heard: Heard<Review, ReviewChange>,
  posted: ReadonlySet<number>,
): Toasted[] {
  const edits = editsSaid({
    before: heard.before.comments,
    now: heard.now.comments,
    changes: editsIn(heard.changes),
    noun: "comment",
    gone: "sent or deleted",
    posted,
  });

  return toasted(
    isMessageLate(heard)
      ? ["Your message is kept under the review's: another was written meanwhile.", ...edits]
      : edits,
  );
}

// What one says of edits of replies, as it does of comments.
export function lateRepliesSaid(
  heard: Heard<readonly Reply[], ReplyChange>,
  posted: ReadonlySet<number>,
): Toasted[] {
  const changes = editsIn(heard.changes);

  return toasted(editsSaid({ ...heard, changes, noun: "reply", gone: "deleted", posted }));
}

// That those that came late aren't part of the review as it goes, where there's any.
export function lateNote(hasLate: boolean): string[] {
  return hasLate ? ["What's also written in another window isn't part of it"] : [];
}
