import type { Reply } from "../shared/replies";
import type { BeingWritten, Placed } from "./being-written";
import type { ReviewComment } from "./comments";
import type { PlaceNow } from "./draft-place";
import type { CommentKey, FileInto } from "./focus-into";
import type { Open } from "./groups";
import { threadKey } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { replyKey } from "./replying";

// How many milliseconds a box under a line has to show again, once focus is lost as it went, before that's
// given up: while nothing's known to show it, as what's changed may still be to be read again, and once a
// diff does, or may, which is to be read.
export const whileUnknown = 1500;
const whileOpening = 5000;

// How many what's open has, while it still lists the file, to show what's being written again, as once the
// file's read again, before the diff that has its line opens in its place, as what's selected in Commits
// may be a commit that hasn't it.
const whileOpen = 1000;

// A file to open, after so many milliseconds.
export interface Opens {
  file: FileInto;
  after: number;
}

// What has the box show again, if anything does, and how many milliseconds it has to.
interface Lost {
  opens: Opens | undefined;
  patience: number;
}

// What's under lines, of what can have focus: what's being written, the comments and the replies pending,
// once those are read, and the pull request's threads.
interface UnderLines {
  writing: BeingWritten | undefined;
  comments: readonly ReviewComment[];
  replies: readonly Pick<Reply, "id" | "thread">[] | undefined;
  threads: readonly Pick<ListedThread, "thread">[];
}

// Where what has the key is, by what it's on, while there is one.
export function placedOf(
  key: CommentKey,
  { writing, comments, replies, threads }: UnderLines,
): Placed | undefined {
  if (key === "draft") {
    return writing;
  }

  const target = comments.find(({ id }) => id === key);

  if (target !== undefined) {
    return { target, where: "line" };
  }

  const thread =
    threads.find((each) => threadKey(each.thread) === key)?.thread.id ??
    replies?.find(({ id }) => replyKey(id) === key)?.thread;

  return thread === undefined ? undefined : { thread, where: "line" };
}

// What has the box with the key show again, of what's placed there, as what's open shows it no more: under
// a line, in the file whose diff shows that now, while what's written where it's listed isn't opened
// anywhere. While what's open still lists its file, a comment or a thread is to show there again, once
// where it is has been read again, or else has been taken from it otherwise, as by its lines not showing
// any more. None at all once there's nothing with the key.
export function lostFor(
  key: CommentKey,
  placed: Placed | undefined,
  { fileOf, isReading, lists }: Pick<PlaceNow, "fileOf" | "isReading" | "lists">,
  open: Open | undefined,
): Lost {
  if (placed === undefined) {
    return { opens: undefined, patience: 0 };
  }

  if (placed.where !== "line") {
    return { opens: undefined, patience: whileUnknown };
  }

  const file = fileOf(placed);
  const stays = file !== undefined && lists(open, file.path);

  if (file === undefined || (stays && key !== "draft")) {
    return { opens: undefined, patience: isReading(placed) ? whileOpening : whileUnknown };
  }

  return { opens: { file, after: stays ? whileOpen : 0 }, patience: whileOpening };
}
