import type { CommentTarget } from "./comments";
import type { ListedThread } from "./pull-threads";
import { pendingSaid } from "./review-text";
import type { Note } from "./review-text";
import { whereRead } from "./thread-listing";
import { starterOf } from "./thread-said";

// What a screen reader says of a comment pending, or being written, after what it's called: which lines
// it's on, and what there is to say of where it goes, if anything.
export function commentDescribed(target: CommentTarget, note?: Note): string {
  const on = `On ${whereRead({ target, path: target.path })}`;

  return note === undefined ? on : `${on}. ${note.said}`;
}

// The same of a reply to the thread with the ID, of those listed: whose thread it's to, and where that
// is, and what comes of that once it's posted. Nothing of one to a thread
// that's gone, or while none are read.
export function replyDescribed(
  threads: { listed: readonly ListedThread[] } | undefined,
  thread: string,
  note?: Note,
): string | undefined {
  const to = threads?.listed.find((each) => each.thread.id === thread);

  if (to === undefined) {
    return undefined;
  }

  const said =
    note === undefined ? [] : [`${note.said.slice(0, 1).toLowerCase()}${note.said.slice(1)}`];

  return [`To ${starterOf(to.thread)}`, whereRead(to), ...said].join(", ");
}

// The same of a thread that replies are pending to, by how many.
export function repliesPending(replies: number): string | undefined {
  return replies === 0 ? undefined : `${pendingSaid(0, replies)} pending`;
}
