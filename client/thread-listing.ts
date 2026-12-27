import { rangeNumbers } from "./comments";
import type { ThreadSection } from "./groups";
import type { ListedThread } from "./pull-threads";
import { authorOf, commentStart, lastReply, markOf, starterOf, threadStart } from "./thread-said";

// Why a thread shows under no line here.
const unplaced = {
  file: "On the file",
  gone: "Its line is gone",
  noFile: "The file isn't here",
  missing: "Its commit couldn't be fetched",
  unread: "Its file couldn't be read",
} as const;

// The number of a thread's line, or the numbers of its lines, or until it's placed, and where it's on
// none, none.
export function lineSaid({ target }: Pick<ListedThread, "target">): string | undefined {
  return target === undefined ? undefined : (rangeNumbers(target) ?? String(target.line));
}

// Where a thread is: its file's name, and its line, or lines, once they're known, where it's on any.
export function whereSaid(listed: Pick<ListedThread, "target" | "path">): string {
  const name = listed.path.slice(listed.path.lastIndexOf("/") + 1);
  const line = lineSaid(listed);

  return line === undefined ? name : `${name}:${line}`;
}

// The same, whole.
export function wholeWhere(listed: Pick<ListedThread, "target" | "path">): string {
  const line = lineSaid(listed);

  return line === undefined ? listed.path : `${listed.path}:${line}`;
}

// What a thread's row is marked with, in the section it's in: that it's resolved, or no longer is, where
// that section's threads aren't, or are, why it's on no line here, and what the thread's marked as there:
// how its lines have changed, or that it's on none of the pull request's any more.
export function marksOf(
  { thread, place }: Pick<ListedThread, "thread" | "place">,
  section: ThreadSection,
): string[] {
  const { isResolved } = thread;
  const inPlace = isResolved === (section === "resolved");
  const mark = markOf(thread, place);

  return [
    ...(inPlace ? [] : [isResolved ? "Resolved" : "Unresolved"]),
    ...(place?.kind === "nowhere" ? [unplaced[place.why]] : []),
    ...(mark === undefined ? [] : [mark]),
  ];
}

function countSaid(comments: number): string {
  return `${comments} comments`;
}

// What there is to say of the answers to a thread, if there are any: who wrote the last, what it says,
// and how many comments there are.
export function repliesSaid(
  thread: ListedThread["thread"],
): { author: string; start: string; count: string } | undefined {
  const last = lastReply(thread);

  return last === undefined
    ? undefined
    : {
        author: authorOf(last),
        start: commentStart(last),
        count: countSaid(thread.comments.length),
      };
}

// All that a thread's row says, as it's read aloud.
export function rowLabel(
  listed: Pick<ListedThread, "thread" | "target" | "path" | "place">,
  section: ThreadSection,
  isNew: boolean,
): string {
  const { thread, target, path } = listed;
  const line = lineSaid(listed);
  const where = `${target?.start === undefined ? "line" : "lines"} ${line} of ${path}`;
  const replies = repliesSaid(thread);

  return [
    `${starterOf(thread)} on ${line === undefined ? path : where}: ${threadStart(thread)}`,
    ...(replies === undefined ? [] : [`${replies.count}, the last by ${replies.author}`]),
    ...(isNew ? ["new"] : []),
    ...marksOf(listed, section),
  ].join(", ");
}

// What a row of the pull request's tab is tinted as.
export function rowTint(current: boolean, hovered: boolean): "current" | "hovered" | "plain" {
  if (current) {
    return "current";
  }

  return hovered ? "hovered" : "plain";
}

// Whether a thread's unfolded in its row, given whether it's to be, where it unfolds there, rather than
// showing in a diff: once it's known that none here shows it.
export function unfoldedIn(
  { place, file }: Pick<ListedThread, "place" | "file">,
  isUnfolded: boolean,
): boolean | undefined {
  return place !== undefined && file === undefined ? isUnfolded : undefined;
}

// How many of the lines GitHub shows with a thread are worth showing: the one it's on, and those before
// it.
const hunkLines = 4;

export function hunkEnd(hunk: string): string {
  return hunk
    .split("\n")
    .filter((line) => !line.startsWith("@@"))
    .slice(-hunkLines)
    .join("\n");
}
