import type { CommentPlace } from "../shared/posting";
import type { PullThread } from "../shared/pull-threads";
import type { CommentTarget } from "./comments";
import { reviewedSaid } from "./marks";
import type { Reviewed } from "./marks";
import type { ListedThread } from "./pull-threads";
import { isOnRemoved, notesOn, pendingLabel } from "./review-list";
import type { ListedComment } from "./review-list";
import { goneFor, pendingSaid } from "./review-text";
import { repliesSaid, whereRead } from "./thread-listing";
import { onlyHereMark, starterOf, startOf, threadStart } from "./thread-said";

// What's said of something after where it is: how what it says starts, and what else there is to say of it.
interface Said {
  body?: string;
  note?: string | undefined;
}

// Where something is, if that's known, and then those of it.
function described(where: string | undefined, { body = "", note }: Said): string | undefined {
  const start = startOf(body);
  const says = [where, start === "" ? undefined : `\u201C${start}\u201D`];

  const said = [says.filter((each) => each !== undefined).join(": "), note ?? ""]
    .filter((each) => each !== "")
    .join(". ");

  return said === "" ? undefined : said;
}

// A comment pending, or being written, and whether its line, or its last, is removed as it shows there.
interface CommentSaid extends Said {
  isRemoved: boolean;
}

// What a screen reader says of it after what it's called: which lines it's on, how it starts, where it
// isn't being written, and what there is to say of where it goes, if anything.
export function commentDescribed(
  target: CommentTarget,
  { isRemoved, ...said }: CommentSaid,
): string | undefined {
  return described(`On ${whereRead({ target, path: target.path }, isRemoved)}`, said);
}

// The same as the review lists it, with why it isn't sent, or can't be posted, as it says there.
export function listedDescribed(
  listed: ListedComment,
  places: ReadonlyMap<number, CommentPlace> | undefined,
  isOwn: boolean,
): string | undefined {
  const notes = notesOn(listed, places?.get(listed.comment.id), isOwn);

  return commentDescribed(listed.target, {
    isRemoved: isOnRemoved(listed),
    body: listed.comment.body,
    note: listed.placed === "gone" ? goneFor : notes?.said,
  });
}

// Which thread a reply's to: who started it, where it is, and that it's changed only here, where it is.
function repliedTo(listed: ListedThread): string {
  const mark = onlyHereMark(listed.place);
  const to = `To ${starterOf(listed.thread)}, ${whereRead(listed)}`;

  return mark === undefined ? to : `${to}, ${mark}`;
}

// The same of a reply to the thread with the ID, of those listed: which that is, but of one to a thread
// that's gone, or while none are read, and what comes of it once the reply's posted.
export function replyDescribed(
  threads: { listed: readonly ListedThread[] } | undefined,
  thread: string,
  said: Said = {},
): string | undefined {
  const to = threads?.listed.find((each) => each.thread.id === thread);

  return described(to && repliedTo(to), said);
}

// That replies are pending to a thread, by how many, if any are.
export function repliesPending(replies: number): string | undefined {
  return replies === 0 ? undefined : `${pendingSaid(0, replies)} pending`;
}

// The last answer to a thread, if it has any: whose it is, and how it starts.
function lastSaid(thread: PullThread): string | undefined {
  const last = repliesSaid(thread);

  return last && described(`Last by ${last.author}`, { body: last.start });
}

// The same of the thread itself, under its line: how it starts, the last answer to it, and those.
export function threadDescribed(thread: PullThread, replies: number): string | undefined {
  return [
    described(undefined, { body: threadStart(thread) }),
    lastSaid(thread),
    repliesPending(replies),
  ]
    .filter((said) => said !== undefined)
    .join(". ");
}

// All that a file's row says after its path, if anything: how far its review is, and how many comments are
// pending on it.
export function fileDescribed(reviewed: Reviewed | undefined, pending: number): string | undefined {
  const said = [
    reviewed && reviewedSaid[reviewed],
    pending === 0 ? undefined : pendingLabel(pending),
  ].filter((each) => each !== undefined);

  return said.length === 0 ? undefined : said.join(", ");
}
