import { draftFile, isStillRead } from "./being-written";
import type { BeingWritten, Placed } from "./being-written";
import { placedOf } from "./box-followed";
import type { CommentTarget, ReviewComment } from "./comments";
import type { CommentKey, FileInto } from "./focus-into";
import { isShown } from "./groups";
import type { Open } from "./groups";
import type { PullRead, PullThreads } from "./pull-context";
import { isReading } from "./pull-said";
import { repliesOn } from "./replying";
import type { KeptReplies } from "./replying";
import type { Opens } from "./review-list";
import type { DraftPlace } from "./starting";
import { isInTab } from "./thread-sections";

// What shows what's being written, and what opens that.
export interface PlacedIn extends Pick<DraftPlace, "onOpen" | "keys" | "onPull"> {
  threads: Pick<PullThreads, "listed">;
  // The files the groups list, and whether the diffs of those comments are on are still being read.
  listed: Opens | undefined;
  isReadingDiffs: boolean;
  // The file whose diff shows the lines, if one that's listed does, or likely does, until it's read
  // which does.
  fileOf: (target: CommentTarget) => FileInto | undefined;
  // What's being written, if anything, and the comments pending.
  writing: BeingWritten | undefined;
  comments: readonly ReviewComment[];
}

export interface PlaceNow extends DraftPlace {
  // Where what has a key is, while there is one.
  placedOf: (key: CommentKey) => Placed | undefined;
  // Whether what's open shows the diff of the file at the path, as what it's opened from still lists it.
  lists: (open: Open | undefined, path: string) => boolean;
  // Whether the files the groups list are known, and whether the pull request's tab lists a thread, by its
  // ID.
  isListed: boolean;
  isInTab: (thread: string) => boolean;
}

// Whether what's open shows the diff of the file at the path, by the files the groups list, and those of
// what's selected in Commits, if that isn't the uncommitted changes.
function stillLists(open: Open | undefined, path: string, listed: Opens | undefined): boolean {
  if (open === undefined || !isShown(open, open.group, path)) {
    return false;
  }

  const now = open.group === "committed" ? listed?.now?.files : undefined;

  return (now ?? listed?.[open.group])?.includes(path) === true;
}

// Where what's being written shows, by that, and by the pull request, as it's read, and the replies kept:
// its tab lists those to its threads.
export function draftPlace(
  { threads, listed, isReadingDiffs, fileOf, writing, comments, onOpen, keys, onPull }: PlacedIn,
  pull: Pick<PullRead, "pullRequest" | "read" | "failure">,
  kept: Pick<KeptReplies, "replies"> | undefined,
): PlaceNow {
  const isReadingThreads = pull.pullRequest !== undefined && isReading(pull);

  return {
    placedOf: (key) =>
      placedOf(key, { writing, comments, replies: kept?.replies, threads: threads.listed }),
    fileOf: (placed) => draftFile(placed, threads.listed, fileOf),
    isReading: (placed) =>
      isStillRead(placed, {
        threads: threads.listed,
        isReadingThreads,
        isReadingDiffs,
        listed,
      }),
    onOpen,
    keys,
    onPull,
    lists: (open, path) => stillLists(open, path, listed),
    isListed: listed !== undefined,
    isInTab: (thread) => isInTab(thread, threads.listed, repliesOn(kept, pull.read?.url)),
  };
}
