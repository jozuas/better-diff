import { draftFile, draftList, isStillRead } from "./being-written";
import type { CommentTarget } from "./comments";
import type { FileInto } from "./focus-into";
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
}

interface Placed extends DraftPlace {
  // Whether the files the groups list are known, and whether the pull request's tab lists a thread, by its
  // ID.
  isListed: boolean;
  isInTab: (thread: string) => boolean;
}

// Where what's being written shows, by that, and by the pull request, as it's read, and the replies kept:
// its tab lists those to its threads.
export function draftPlace(
  { threads, listed, isReadingDiffs, fileOf, onOpen, keys, onPull }: PlacedIn,
  pull: Pick<PullRead, "pullRequest" | "read" | "failure">,
  kept: Pick<KeptReplies, "replies"> | undefined,
): Placed {
  const isReadingThreads = pull.pullRequest !== undefined && isReading(pull);

  function inTab(thread: string): boolean {
    return isInTab(thread, threads.listed, repliesOn(kept, pull.read?.url));
  }

  return {
    fileOf: (writing) => draftFile(writing, threads.listed, fileOf),
    isReading: (writing) =>
      isStillRead(writing, {
        threads: threads.listed,
        isReadingThreads,
        isReadingDiffs,
        listed,
      }),
    listOf: (writing) => draftList(writing, inTab),
    onOpen,
    keys,
    onPull,
    isListed: listed !== undefined,
    isInTab: inTab,
  };
}
