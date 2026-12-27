import { followed, nearbyOf } from "./following";
import type { Followed } from "./following";
import type { ThreadChange } from "./pull-threads";
import type { Anchor, CommentTarget, MergeBase } from "./review";
import type { Between } from "./versions";

export { squeezed } from "./following";

// A line of a version, as the review numbers it, on the side a comment on it is kept on, and for one
// of a merge base, with which that is.
export type LineOnSide = Omit<CommentTarget, "path" | "start">;

// A version of a file that its uncommitted changes go from, or to.
export type UncommittedVersion = "head" | "worktree";

// A version of a file the review numbers lines in, which a comment's line is in: HEAD's, the
// worktree's, or the one where the branch left its base. Not a column of a diff, old or new, which
// shows HEAD and the worktree only in an uncommitted diff.
export type Version = UncommittedVersion | "mergeBase";

// The version of the uncommitted changes a side's lines are in.
const uncommitted = { old: "head", new: "worktree" } as const;

// The version the line a comment's kept on is in.
export function versionOf({ side, base }: Omit<LineOnSide, "line">): Version {
  return base === undefined ? uncommitted[side] : "mergeBase";
}

// The lines of a version the review numbers lines in, by their numbers there, as comments are placed
// on them, without whitespace, as Hide whitespace has a line whose only change is to whitespace
// unchanged, null for a version the review has no lines of, as a binary file, and undefined while
// they aren't read.
type VersionLines = readonly string[] | null | undefined;

// The lines of a file where the branch left its base, and which merge base that is.
interface MergeBaseLines {
  base: MergeBase;
  lines: VersionLines;
}

// The lines of each of the versions of a file: of HEAD and the worktree, and of the merge base, null
// where the branch has none, and undefined while it isn't read.
export interface Versions {
  head: VersionLines;
  worktree: VersionLines;
  mergeBase?: MergeBaseLines | null | undefined;
}

// How many lines before a comment's line, and after it, tell it apart from others with its text: as
// many as git shows around a change.
export const around = 3;

// The versions a line kept in one can be in: that, and then those before it, which the diffs show it
// removed from once none after them has it.
const inTurn: Record<Version, readonly Version[]> = {
  worktree: ["worktree", "head", "mergeBase"],
  head: ["head", "mergeBase"],
  mergeBase: ["mergeBase"],
};

// The lines of the version, for a line kept with the merge base, if it's of one. A merge base's are
// those of the one the branch has now, as where it's rebased, or merges its base, while its base is the
// same one, or while it leaves another base at the same commit, and else none.
function linesIn(
  version: Version,
  base: MergeBase | undefined,
  { mergeBase, ...versions }: Versions,
): VersionLines {
  if (version !== "mergeBase") {
    return versions[version];
  }

  if (!mergeBase) {
    return mergeBase;
  }

  return base === undefined ||
    mergeBase.base.ref === base.ref ||
    mergeBase.base.commit === base.commit
    ? mergeBase.lines
    : null;
}

// Whether the versions the target's lines are in are read, which tells where they are now.
export function isRead(
  target: CommentTarget,
  versions: Versions | undefined,
): versions is Versions {
  return (
    versions !== undefined &&
    [target, target.start ?? target].every(
      (on) => linesIn(versionOf(on), on.base, versions) !== undefined,
    )
  );
}

// Where a line is now, or what's in its place, in a version.
interface Found {
  version: Version;
  line: number;
}

// Where the first of a comment's lines is, and whether that's the line itself, not what's in its place.
interface FoundFirst extends Found {
  isIt: boolean;
}

// What a line was between, among the lines of the version, by its anchor. Undefined for a version that
// has none, or isn't read.
function betweenIn(
  { line, anchor, base }: LineOnSide,
  version: Version,
  versions: Versions,
): Between | undefined {
  const lines = linesIn(version, base, versions);

  return lines && lines.length > 0 && anchor ? followed(anchor, line, lines).between : undefined;
}

// The line in the first of the versions that has it, of those the review has lines of, and has read: by
// its anchor, or where it has none, as one kept from before comments had them, by its own number, in its
// own version alone.
function foundIn(on: LineOnSide, among: readonly Version[], versions: Versions): Found | undefined {
  const { line, anchor, base } = on;

  const [found] = among.flatMap((version) => {
    const lines = linesIn(version, base, versions);

    if (!lines) {
      return [];
    }

    const own = version === versionOf(on) ? line : undefined;
    const now = anchor === undefined ? own : followed(anchor, line, lines).line;

    return now === undefined ? [] : [{ version, line: now }];
  });

  return found;
}

// The last of the lines that have the place of one its version no longer has, or where none do, the one
// before it, or at the start of the file, its first.
function lastInstead(on: LineOnSide, versions: Versions): Found | undefined {
  const version = versionOf(on);
  const between = betweenIn(on, version, versions);

  return between && { version, line: Math.max(1, between.after - 1) };
}

// Whether a line found in a version before its own leaves the first of its comment's lines behind, as
// their own version still has that, and that one doesn't.
function leavesFirst(
  { version }: Found,
  target: CommentTarget,
  start: LineOnSide,
  versions: Versions,
): boolean {
  const own = versionOf(target);

  return (
    versionOf(start) === own &&
    foundIn(start, [own], versions) !== undefined &&
    foundIn(start, [version], versions) === undefined
  );
}

// Where the last of a comment's lines is: in the first of the versions that has it, but on what's in its
// place in its own where it would leave the first behind, as a diff shows what it adds after what it
// removes, or where none has it.
function lastOf(target: CommentTarget, versions: Versions): Found | undefined {
  const { start } = target;
  const found = foundIn(target, inTurn[versionOf(target)], versions);

  return found === undefined || (start && leavesFirst(found, target, start, versions))
    ? lastInstead(target, versions)
    : found;
}

// The first of the lines that have the place of the first of a comment's lines, in the version its last
// is in.
function firstInstead(
  { version }: Found,
  start: LineOnSide,
  versions: Versions,
): Found | undefined {
  const between = betweenIn(start, version, versions);

  return between && { version, line: Math.min(between.before + 1, between.after) };
}

// Where the first of a comment's lines is, by where its last is: in a version that has it, that the last
// is in before others where the last is no longer in its own, or where none does, on what's in its
// place in that. Undefined where that isn't before the last.
function firstFor(
  last: Found,
  target: CommentTarget,
  start: LineOnSide,
  versions: Versions,
): FoundFirst | undefined {
  const own = versionOf(target);
  const among = inTurn[versionOf(start)];
  const moved = among.filter((each) => each === last.version && each !== own);
  const found = foundIn(start, [...moved, ...among], versions);
  const first = found ?? firstInstead(last, start, versions);

  return first === undefined || (first.version === last.version && first.line >= last.line)
    ? undefined
    : { ...first, isIt: found !== undefined };
}

// The line, as a comment on it is kept, at the one it is now.
function keptAt(on: LineOnSide, { version, line }: Found, { mergeBase }: Versions): LineOnSide {
  if (version === versionOf(on)) {
    return line === on.line ? on : { ...on, line };
  }

  return {
    side: version === "worktree" ? "new" : "old",
    line,
    ...(on.anchor && { anchor: on.anchor }),
    ...(version === "mergeBase" && mergeBase && { base: mergeBase.base }),
  };
}

// How the lines a comment was on have changed since it was made: whether anything's in their place,
// whether they're several, and where it's on what is, the last of its own, and whether each is there.
export interface LineChange extends Pick<ThreadChange, "how" | "was"> {
  isSeveral: boolean;
}

// How many lines a comment is on before the last of them, where its first is of the same version.
export function linesBefore({ start, ...on }: CommentTarget): number {
  return start !== undefined && versionOf(start) === versionOf(on) ? on.line - start.line : 0;
}

// The last of the lines a comment was on, as many as are kept with it, and whether each is still there.
function linesThen(
  target: CommentTarget,
  { text, before }: Anchor,
  { line, above }: Followed,
): LineChange["was"] {
  const from = Math.max(0, before.length - linesBefore(target));

  return [
    ...before.slice(from).map((each, at) => ({
      text: each,
      isKept: above.at(from + at - before.length) !== undefined,
    })),
    { text, isKept: line !== undefined },
  ];
}

// Whether the line's in the version it was made a comment on in, or once a commit has removed it from
// HEAD too, in the one before that, as it was removed already.
function isAsItWas(on: LineOnSide, { version }: Found): boolean {
  const own = versionOf(on);

  return version === own || own === "head";
}

// How the lines the comment was on have changed, if they have, by where the last of them is now, and the
// first.
function changeOf(
  { anchor, ...on }: CommentTarget,
  [last, first]: readonly [Found, FoundFirst | undefined],
  versions: Versions,
): LineChange | undefined {
  const lines = linesIn(versionOf(on), on.base, versions);

  if (!lines || anchor === undefined) {
    return undefined;
  }

  const found = followed(anchor, on.line, lines);
  const isOnOwn = last.version === versionOf(on);
  const was = isOnOwn ? linesThen(on, anchor, found) : [];

  if (
    isAsItWas(on, last) &&
    (on.start === undefined || (first?.isIt === true && isAsItWas(on.start, first))) &&
    was.every(({ isKept }) => isKept)
  ) {
    return undefined;
  }

  const { before, after } = found.between;
  const start = on.start && betweenIn(on.start, versionOf(on), versions);

  return {
    how: after - before === 1 && (start ?? found.between).before === before ? "removed" : "changed",
    isSeveral: on.start !== undefined,
    was,
  };
}

// Where a comment is in the versions of its file now: on which lines, and how those it was on have
// changed, if they have.
export interface Placed {
  target: CommentTarget;
  change: LineChange | undefined;
}

// Where the target's lines are in the versions of its file: the lines themselves, in the version
// they were in, or once that hasn't the last of them, in one before it, as a diff shows it removed, or
// else what's in their place. The same target where they're where they were, and undefined where the
// versions they're in aren't read, or there's no place for the last of them, as once its file's gone.
export function placeOf(target: CommentTarget, versions: Versions | undefined): Placed | undefined {
  if (!isRead(target, versions)) {
    return undefined;
  }

  const last = lastOf(target, versions);

  if (last === undefined) {
    return undefined;
  }

  const { path, start, ...on } = target;
  const first = start && firstFor(last, target, start, versions);
  const change = changeOf(target, [last, first], versions);
  const line = keptAt(on, last, versions);
  const from = start && first && keptAt(start, first, versions);

  if (line === on && from === start) {
    return { target, change };
  }

  return { target: { path, ...line, ...(from && { start: from }) }, change };
}

// The target on the lines placeOf has its lines on.
export function placedIn(
  target: CommentTarget,
  versions: Versions | undefined,
): CommentTarget | undefined {
  return placeOf(target, versions)?.target;
}

// The line with what tells more of the lines around it in its version than was kept as a comment was
// started on it, once that's read, and has it.
function rememberedOn<On extends LineOnSide>(on: On, versions: Versions): On {
  const { anchor, line, base } = on;
  const lines = linesIn(versionOf(on), base, versions);

  if (!lines || anchor === undefined || anchor.nearby !== undefined) {
    return on;
  }

  const now = followed(anchor, line, lines).line;

  return now === undefined
    ? on
    : { ...on, line: now, anchor: { ...anchor, nearby: nearbyOf(lines, now - 1) } };
}

// The target with what tells more of the lines around each of its lines, in the versions of its file,
// as they're read once a comment's started on it, the same one where nothing more does.
export function remembered(target: CommentTarget, versions: Versions | undefined): CommentTarget {
  if (versions === undefined) {
    return target;
  }

  const { start, ...on } = target;
  const last = rememberedOn(on, versions);
  const first = start && rememberedOn(start, versions);

  if (last === on && first === start) {
    return target;
  }

  return first === undefined ? last : { ...last, start: first };
}
