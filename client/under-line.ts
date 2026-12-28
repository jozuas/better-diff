import { linesBefore } from "../shared/placing";
import type { PlaceBetween, PullThread, ThreadChange, ThreadPlace } from "../shared/pull-threads";
import type { CommentTarget, Editing, NumberedFile, ReviewComment } from "./comments";
import type { Between } from "./committed-files";
import type { NumberedLine } from "./lines";
import { hasLine, numberIn, versionOf } from "./numbering";
import { sides } from "./side-by-side";
import type { Side } from "./side-by-side";

// Where a thread is that shows on lines here.
export type LinesPlace = Extract<ThreadPlace, { kind: "lines" }>;

// A thread of the pull request on lines here: the thread, where it is, and in the diffs of commits
// selected, where those have its line, the lines it's on, of those, in the version of the file that has
// them, and whether they show for it, where they're unchanged ones outside the hunks.
export interface ThreadOnLines {
  thread: PullThread;
  place: LinesPlace;
  inCommits: (Omit<PlaceBetween, "isChanged"> & { between: Between }) | undefined;
  target: CommentTarget;
  holdsLines: boolean;
  // In a diff that shows it, the lines it was on, where that doesn't.
  original?: ThreadChange["was"];
}

// A thread of the pull request on a file as a whole, which the file's diffs show over their lines: the
// thread, where it is, and the path the uncommitted changes have the file at.
export interface ThreadOnFile {
  thread: PullThread;
  place: ThreadPlace;
  path: string;
}

// A thread as a diff shows it: under the lines it's on, or on none, over them all, where it's on the file
// as a whole.
export interface ShownOn extends Pick<ThreadOnLines, "thread" | "original"> {
  place: ThreadPlace;
  target?: CommentTarget;
}

// The lines the thread was on, where the diff shows it on others, in their place, or on the last of
// several that have changed, but for those only uncommitted changes have, which the diff of those has,
// and HEAD, and for where it's on the merge base's, which a diff has them beside.
function originalOf({ place: { change }, target }: ThreadOnLines): ThreadChange["was"] {
  if (change === undefined) {
    return [];
  }

  const hasOthers =
    change.instead.includes(target) ||
    (change.was.length > 1 && change.by !== "uncommitted" && versionOf(target) !== "mergeBase");

  return hasOthers ? change.was : [];
}

// Tells what's on a line of a diff's side apart from what's on others, and on none.
function numberKey(side: Side, line: number | undefined): string {
  return JSON.stringify([side, line]);
}

// The key of the line of the file's diff that the thread's on, where it's a diff of the commits that's
// known for.
function ownKey({ between }: NumberedFile, { inCommits }: ThreadOnLines): string | undefined {
  return between !== undefined &&
    inCommits?.between.from === between.from &&
    inCommits.between.to === between.to
    ? numberKey(inCommits.side, inCommits.line)
    : undefined;
}

// Whether the thread shows under those lines of the file's diff: under its own, in each version the
// diff has them in, and in a diff with none of those, under what's in their place in the version it
// goes to, HEAD for a committed one, or else in the other.
function showsIn({ numbering }: NumberedFile, { place, target }: ThreadOnLines): boolean {
  function has(on: CommentTarget): boolean {
    return hasLine(numbering, on);
  }

  if (place.on.some(has)) {
    return place.on.includes(target);
  }

  const instead = place.change?.instead;
  const inTurn = numbering.head.column === "new" ? instead?.toReversed() : instead;

  return inTurn?.find(has) === target;
}

// Tells the comments on a line of a version apart from those on others.
function targetKey(target: CommentTarget): string {
  return JSON.stringify([target.path, versionOf(target), target.line]);
}

// Each by the key of the line it's on, which it's given with, in their order.
function byLine<Each>(
  keyed: readonly (readonly [key: string, each: Each])[],
): ReadonlyMap<string, Each[]> {
  const lines = new Map<string, Each[]>();

  for (const [key, each] of keyed) {
    lines.set(key, [...(lines.get(key) ?? []), each]);
  }

  return lines;
}

// The comments by the key of the line each is on, in the order they were made.
export function threadsOf(
  comments: readonly ReviewComment[],
): ReadonlyMap<string, ReviewComment[]> {
  return byLine(comments.map((comment) => [targetKey(comment), comment]));
}

// The pull request's threads by the key of the line each is on.
export function pullThreadsOf(
  threads: readonly ThreadOnLines[],
): ReadonlyMap<string, ThreadOnLines[]> {
  return byLine(threads.map((thread) => [targetKey(thread.target), thread]));
}

// What shows under the lines of a file's diffs: the pull request's threads on them, and the comments
// pending on the file on the lines theirs are in its versions, each by the key of the line it's on,
// and the comment being written on it, if any, on the line its line is, or while the versions its
// lines are in aren't read, as on the line it was started on. And for the one diff, the threads on
// lines of its own, by the keys of those.
export interface FileComments {
  pullThreads: ReadonlyMap<string, readonly ThreadOnLines[]>;
  ownThreads?: ReadonlyMap<string, readonly ThreadOnLines[]>;
  threads: ReadonlyMap<string, readonly ReviewComment[]>;
  editing: Editing | undefined;
}

// What shows under the lines of the file's diff, of what shows under those of all diffs: each of the
// pull request's threads on the file where the diff shows it.
export function shownIn({ pullThreads, ...shown }: FileComments, file: NumberedFile): FileComments {
  const threads = [...pullThreads.values()]
    .flat()
    .filter(({ target }) => target.path === file.path);

  const own: [string, ThreadOnLines][] = [];
  const others: ThreadOnLines[] = [];

  for (const thread of threads) {
    const key = ownKey(file, thread);

    if (key !== undefined) {
      own.push([key, thread]);
    } else if (showsIn(file, thread)) {
      others.push({ ...thread, original: originalOf(thread) });
    }
  }

  return { ...shown, pullThreads: pullThreadsOf(others), ownThreads: byLine(own) };
}

// The keys of a line of a diff, on both sides, or on the one it shows on, side by side.
export function numberKeys(line: NumberedLine, column?: Side): string[] {
  const shown = column === undefined ? sides : [column];

  return shown.map((side) => numberKey(side, numberIn(line, side)));
}

// What shows under a line: the pull request's threads on it, in the order they were started, then the
// comments pending on it, in the order they were made, and the comment being written on it, if any.
export interface Thread {
  pullThreads: readonly ThreadOnLines[];
  comments: readonly ReviewComment[];
  editing: Editing | undefined;
}

function byId(comment: ReviewComment, other: ReviewComment): number {
  return comment.id - other.id;
}

// When the thread was started, in milliseconds since 1970.
export function startedAt({ comments: [first] }: PullThread): number {
  return first?.written ?? 0;
}

function byStart({ thread }: ThreadOnLines, { thread: other }: ThreadOnLines): number {
  return startedAt(thread) - startedAt(other);
}

// The threads, each once, as one on an unchanged line is on it in several versions.
function onceEach(threads: readonly ThreadOnLines[]): ThreadOnLines[] {
  return threads.filter(
    ({ thread }, at) => threads.findIndex((other) => other.thread.id === thread.id) === at,
  );
}

// What's shown, unless it's nothing.
function unlessNothing(shown: Thread): Thread | undefined {
  return shown.pullThreads.length === 0 &&
    shown.comments.length === 0 &&
    shown.editing === undefined
    ? undefined
    : shown;
}

// What shows under the line whose comments are on the targets, and which has the keys among its own
// diff's, of what shows under its file's: each of the pull request's threads once, though it's on
// several of them, and undefined where nothing is on any. A comment's id is greater than those of the
// comments made before it.
export function threadAt(
  { pullThreads, ownThreads, threads, editing }: FileComments,
  targets: readonly CommentTarget[],
  numbers?: readonly string[],
): Thread | undefined {
  const keys = targets.map(targetKey);

  const shown = [
    ...keys.flatMap((key) => pullThreads.get(key) ?? []),
    ...(numbers?.flatMap((key) => ownThreads?.get(key) ?? []) ?? []),
  ];

  return unlessNothing({
    pullThreads: onceEach(shown).toSorted(byStart),
    comments: keys.flatMap((key) => threads.get(key) ?? []).toSorted(byId),
    editing:
      editing?.where === "line" && keys.includes(targetKey(editing.target)) ? editing : undefined,
  });
}

// What shows under a line on the old side, but for the pull request's threads that show level with
// it on the new one, as one on an unchanged line does.
export function besideNew(old: Thread | undefined, beside?: Thread): Thread | undefined {
  if (old === undefined || beside === undefined) {
    return old;
  }

  return unlessNothing({
    ...old,
    pullThreads: old.pullThreads.filter(
      ({ thread }) => !beside.pullThreads.some((other) => other.thread.id === thread.id),
    ),
  });
}

// How many unchanged lines outside the hunks show for what shows under one of them, up to that one: as
// many as a comment pending or being written, or a thread that has its lines show, is on, the most of
// them, or none, where nothing under it has any show.
export function linesHeld(shown: Thread | undefined): number {
  const held = shown && [
    ...shown.comments,
    ...(shown.editing === undefined ? [] : [shown.editing.target]),
    ...shown.pullThreads.flatMap(({ target, holdsLines }) => (holdsLines ? [target] : [])),
  ];

  return Math.max(0, ...(held ?? []).map((target) => 1 + linesBefore(target)));
}
