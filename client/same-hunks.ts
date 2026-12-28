import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";

type Hunk = RpcOutput<typeof diffRpc>["hunks"][number];

// A hunk, by where it starts in each version of the file, and its lines.
export type HunkAt = Pick<Hunk, "oldStart" | "newStart" | "lines">;

type Version = "oldStart" | "newStart";

// How many of the hunks start in the version where hunks did before.
function startingAsBefore(
  before: readonly HunkAt[],
  hunks: readonly HunkAt[],
  version: Version,
): number {
  const starts = new Set(before.map((hunk) => hunk[version]));

  return hunks.filter((hunk) => starts.has(hunk[version])).length;
}

// The version the hunks start in where they did before, as only the other one changed: staging a
// hunk changes only the index, and an agent's changes only the worktree. The one where more of them
// do, or else the old version, which a change to the worktree leaves as it was.
function keptVersion(before: readonly HunkAt[], hunks: readonly HunkAt[]): Version {
  return startingAsBefore(before, hunks, "newStart") > startingAsBefore(before, hunks, "oldStart")
    ? "newStart"
    : "oldStart";
}

// One of a diff's hunks: its index, from which line it has those of the version kept, and up to which,
// and its lines, however they're coloured, as text.
interface Placed {
  index: number;
  start: number;
  end: number;
  lines: string;
}

// The lines each version hasn't.
const missing = { oldStart: "added", newStart: "removed" } as const;

function placedIn(hunks: readonly HunkAt[], version: Version): Placed[] {
  return hunks.map((hunk, index) => ({
    index,
    start: hunk[version],
    end: hunk[version] + hunk.lines.filter(({ kind }) => kind !== missing[version]).length,
    lines: JSON.stringify(hunk.lines.map(({ kind, text, newline }) => [kind, text, newline])),
  }));
}

// The hunks no other has the lines of, by those.
function byLines(hunks: readonly Placed[]): Map<string, Placed | undefined> {
  const found = new Map<string, Placed | undefined>();

  for (const hunk of hunks) {
    found.set(hunk.lines, found.has(hunk.lines) ? undefined : hunk);
  }

  return found;
}

// How many lines are between the two, or 0 where they have some of the same.
function apart(hunk: Placed, other: Placed): number {
  return Math.max(0, hunk.start - other.end, other.start - hunk.end);
}

// Of the hunks, the first of those nearest to where one was.
function nearestTo(was: Placed, hunks: readonly Placed[]): Placed | undefined {
  const distances = hunks.map((hunk) => apart(was, hunk));

  return hunks[distances.indexOf(Math.min(...distances))];
}

// How a diff's hunks are those it had before, all by index.
export interface Kinship {
  // Which of those before each of them is, if it's one of them, and whether it has the same lines.
  origins: readonly ({ index: number; same: boolean } | undefined)[];
  // The nearest of them to where each of those before was that's none of them now, if there are any.
  nearest: ReadonlyMap<number, number>;
}

// A hunk is the one before with its lines, though it's moved, as once an agent adds lines above it or
// others there are staged: the one that started where it does in the version kept, or else, as where
// both versions changed, the one other hunk that has them. Or it's the first of those that had some of
// the lines of the version kept that it has, though it has others by now.
export function kinshipOf(before: readonly HunkAt[], hunks: readonly HunkAt[]): Kinship {
  const version = keptVersion(before, hunks);
  const then = placedIn(before, version);
  const now = placedIn(hunks, version);
  const byStart = new Map(then.map((hunk) => [hunk.start, hunk]));
  const byLinesThen = byLines(then);
  const byLinesNow = byLines(now);
  const origins = new Map<Placed, Placed>();
  const left = new Set(then);

  function stayed(hunk: Placed): Placed | undefined {
    const was = byStart.get(hunk.start);

    return was?.lines === hunk.lines ? was : undefined;
  }

  function moved(hunk: Placed): Placed | undefined {
    return byLinesNow.get(hunk.lines) === hunk ? byLinesThen.get(hunk.lines) : undefined;
  }

  function changed(hunk: Placed): Placed | undefined {
    return [...left].find((was) => apart(was, hunk) === 0);
  }

  for (const find of [stayed, moved, changed]) {
    for (const hunk of now) {
      const was = origins.has(hunk) ? undefined : find(hunk);

      if (was !== undefined && left.has(was)) {
        origins.set(hunk, was);
        left.delete(was);
      }
    }
  }

  return {
    origins: now.map((hunk) => {
      const was = origins.get(hunk);

      return was && { index: was.index, same: was.lines === hunk.lines };
    }),
    nearest: new Map(
      [...left].flatMap((was) => {
        const nearest = nearestTo(was, now);

        return nearest === undefined ? [] : [[was.index, nearest.index]];
      }),
    ),
  };
}

// What a hunk's known by as the diff it's in changes.
interface KnownHunk {
  // The same as long as it's there, whichever lines it has by now: what shows it is kept by it.
  key: string;
  // Another once its lines are others: what's selected in it, or asked of it, is kept by it.
  name: string;
}

export interface KnownHunks {
  // What each key and name starts with, which no other diff's do.
  prefix: string;
  // How many of those there have been.
  count: number;
  hunks: readonly KnownHunk[];
  // Of the hunks there were before the diff last changed that went then, by their keys, the index of the
  // one nearest to where each was.
  gone: ReadonlyMap<string, number>;
}

// What the hunks are known by that are those before as the kinship has it.
export function knownAs(
  { prefix, count, hunks }: KnownHunks,
  { origins, nearest }: Kinship,
): KnownHunks {
  let given = count;

  const known = origins.map((origin): KnownHunk => {
    const was = origin && hunks[origin.index];

    if (was !== undefined && origin?.same === true) {
      return was;
    }

    given += 1;

    const name = `${prefix}${String(given)}`;

    return { key: was?.key ?? name, name };
  });

  return {
    prefix,
    count: given,
    hunks: known,
    gone: new Map(
      hunks.flatMap(({ key }, index) => {
        const heir = nearest.get(index);

        return heir === undefined ? [] : [[key, heir]];
      }),
    ),
  };
}
