import { rangeNumbers } from "./comments";
import type { CommentTarget } from "./comments";
import type { ThreadSection } from "./groups";
import { versionOf } from "./numbering";
import { pathParts } from "./path-parts";
import type { PathParts } from "./path-parts";
import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import {
  authorOf,
  commentStart,
  lastReply,
  markOf,
  resolvedSaid,
  starterOf,
  threadStart,
} from "./thread-said";
import { isUnanswered } from "./thread-turns";

// That a thread's on its file as a whole, rather than on a line of it.
export const onFileSaid = "On the file";

// Why a thread shows under no line here.
const unplaced = {
  file: onFileSaid,
  gone: "Its line is gone",
  noFile: "The file isn't here",
  missing: "Its commit couldn't be fetched",
  unread: "Its file couldn't be read",
} as const;

function numbersOf(target: CommentTarget): string {
  return rangeNumbers(target) ?? String(target.line);
}

// Whether the line, or the first and the last of several, are on the old side alone, as those that are
// removed.
function isOld(target: CommentTarget): boolean {
  return target.side === "old" && versionOf(target.start ?? target) === versionOf(target);
}

// The number of a thread's line, marked as the review marks a comment's where that's removed, or the
// numbers of its lines, or until it's placed, and where it's on none, none.
export function lineSaid({ target }: Pick<ListedThread, "target">): string | undefined {
  if (target === undefined) {
    return undefined;
  }

  return target.start === undefined && isOld(target) ? `\u2212${target.line}` : numbersOf(target);
}

// The number, or numbers, as they're after a file's name, where they'd be taken for those of the file as
// it is, unless it's said that they're of lines removed.
function lineAfter({ target }: Pick<ListedThread, "target">): string {
  return target === undefined ? "" : `:${numbersOf(target)}${isOld(target) ? " (removed)" : ""}`;
}

// The parts of where a thread is: how its file's name starts, which is cut short where there's no room for
// it, how that ends, and its line, or lines, once they're known, where it's on any.
interface WhereParts extends Omit<PathParts, "folders"> {
  line: string;
}

export function whereParts(listed: Pick<ListedThread, "target" | "path">): WhereParts {
  const { start, end } = pathParts(listed.path);

  return { start, end, line: lineAfter(listed) };
}

// The same, as one.
export function whereSaid(listed: Pick<ListedThread, "target" | "path">): string {
  const { start, end, line } = whereParts(listed);

  return `${start}${end}${line}`;
}

// The same, with all of the file's path.
export function wholeWhere(listed: Pick<ListedThread, "target" | "path">): string {
  return `${listed.path}${lineAfter(listed)}`;
}

// What a thread's marked with for being resolved, or no longer being, in the section it's in: who resolved
// one the viewer started without answering them, and else nothing, where that section's threads all are,
// or none is.
function resolvingMark(
  thread: ListedThread["thread"],
  section: ThreadSection,
  viewer: string,
): string | undefined {
  if (isUnanswered(thread, viewer)) {
    return `${resolvedSaid(thread)}, no reply`;
  }

  const { isResolved } = thread;

  if (isResolved === (section === "resolved")) {
    return undefined;
  }

  return isResolved ? "Resolved" : "Unresolved";
}

// Who reads the threads, and whether the pull request has commits that aren't here.
interface Reading {
  viewer: string;
  isBehind: boolean;
}

// What a thread's row is marked with, in the section it's in, as the viewer reads it: that it's resolved,
// or no longer is, why it's on no line here, and what the thread's marked as there: how its lines have
// changed, or that it's on none of the pull request's any more.
export function marksOf(
  { thread, place }: Pick<ListedThread, "thread" | "place">,
  section: ThreadSection,
  { viewer, isBehind }: Reading,
): string[] {
  const resolving = resolvingMark(thread, section, viewer);
  const mark = markOf(thread, place, isBehind);

  return [
    ...(resolving === undefined ? [] : [resolving]),
    ...(place?.kind === "nowhere" ? [unplaced[place.why]] : []),
    ...(mark === undefined ? [] : [mark]),
  ];
}

function countSaid(comments: number): string {
  return `${comments} ${comments === 1 ? "comment" : "comments"}`;
}

// Where a thread is, in words: its line, or lines, of its file, or only that, where it's on none, and that
// they're removed, as those on the old side are, unless it's told, but where they're on both.
export function whereRead(
  { target, path }: Pick<ListedThread, "target" | "path">,
  isRemoved = target?.side === "old",
): string {
  if (target === undefined) {
    return path;
  }

  const { start } = target;
  const isOnBoth = start !== undefined && versionOf(start) !== versionOf(target);
  const lines = `${start === undefined ? "line" : "lines"} ${numbersOf(target)} of ${path}`;

  return isRemoved && !isOnBoth ? `removed ${lines}` : lines;
}

// Whether a thread's resolved, and of the unresolved ones, which it is, or else, that GitHub hides it.
function stateSaid(
  { id, isResolved }: ListedThread["thread"],
  unresolved: readonly ListedThread[],
): string {
  const at = unresolved.findIndex(({ thread }) => thread.id === id);

  if (at !== -1) {
    return `Unresolved thread ${at + 1} of ${unresolved.length}`;
  }

  return isResolved ? "Resolved thread" : "Hidden thread";
}

// What a thread's called under its line, of those listed: which it is, who started it, where it is, and
// how many comments it has.
export function threadName(
  thread: ListedThread["thread"],
  listed: readonly ListedThread[],
): string {
  const own = listed.find((each) => each.thread.id === thread.id);

  return [
    `${stateSaid(thread, unresolvedOf(listed))} by ${starterOf(thread)}`,
    ...(own === undefined ? [] : [whereRead(own)]),
    countSaid(thread.comments.length),
  ].join(", ");
}

// What's read out once GitHub has resolved a thread, or unresolved it, with how many of those listed then aren't.
export function resolvingSaid(
  { id, isResolved }: ListedThread["thread"],
  listed: readonly ListedThread[],
): string {
  const others = unresolvedOf(listed).filter(({ thread }) => thread.id !== id).length;

  return isResolved
    ? `Thread unresolved, ${others + 1} unresolved`
    : `Thread resolved, ${others} unresolved`;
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
  { isNew, viewer, isBehind }: Reading & { isNew: boolean },
): string {
  const { thread } = listed;
  const replies = repliesSaid(thread);

  return [
    `${starterOf(thread)} on ${whereRead(listed)}: ${threadStart(thread)}`,
    ...(replies === undefined
      ? []
      : [`${replies.count}, the last by ${replies.author}: ${replies.start}`]),
    ...(isNew ? ["new"] : []),
    ...marksOf(listed, section, { viewer, isBehind }),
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
