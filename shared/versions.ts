import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "./diff";

type Line = RpcOutput<typeof diffRpc>["hunks"][number]["lines"][number];

// A hunk, by the kind of each of its lines.
export interface Hunk {
  oldStart: number;
  newStart: number;
  lines: readonly Pick<Line, "kind">[];
}

// How many lines of the version a hunk goes from come before its own, and up to its last, and as
// many of the version it goes to. A hunk without lines of a version starts after the line before
// it, as git numbers it.
function spanOf({ oldStart, newStart, lines }: Hunk) {
  const old = lines.filter(({ kind }) => kind !== "added").length;
  const added = lines.filter(({ kind }) => kind !== "removed").length;
  const oldBefore = old === 0 ? oldStart : oldStart - 1;
  const newBefore = added === 0 ? newStart : newStart - 1;

  return { oldBefore, newBefore, oldAfter: oldBefore + old, newAfter: newBefore + added };
}

// The number, in the version the hunk goes to, of its line at the number in the version it goes
// from, or undefined if it removes it.
function within({ oldStart, newStart, lines }: Hunk, number: number): number | undefined {
  let old = oldStart;
  let added = newStart;

  for (const { kind } of lines) {
    if (kind !== "added" && old === number) {
      return kind === "removed" ? undefined : added;
    }

    old += kind === "added" ? 0 : 1;
    added += kind === "removed" ? 0 : 1;
  }

  return undefined;
}

// The number, in the version a diff goes to, of the line at the number in the version it goes
// from, by the diff's hunks, or undefined if they remove it.
export function forward(hunks: readonly Hunk[], number: number): number | undefined {
  let shift = 0;

  for (const hunk of hunks) {
    const { oldBefore, newBefore, oldAfter, newAfter } = spanOf(hunk);

    if (number <= oldBefore) {
      return number + newBefore - oldBefore;
    }

    if (number <= oldAfter) {
      return within(hunk, number);
    }

    shift = newAfter - oldAfter;
  }

  return number + shift;
}

const swapped = { context: "context", removed: "added", added: "removed" } as const;

// The hunk of the diff the other way round, from the version it goes to to the one it goes from.
function reversed({ oldStart, newStart, lines }: Hunk): Hunk {
  return {
    oldStart: newStart,
    newStart: oldStart,
    lines: lines.map(({ kind }) => ({ kind: swapped[kind] })),
  };
}

// The number, in the version a diff goes from, of the line at the number in the version it goes
// to, by the diff's hunks, or undefined if they add it.
export function backward(hunks: readonly Hunk[], number: number): number | undefined {
  return forward(hunks.map(reversed), number);
}

// A diff's hunks, and which way it's gone through: forward, or backward.
type Step = readonly [hunks: readonly Hunk[], step: typeof forward];

// The line at the number's number once each of the diffs, by its hunks, has taken it one step its
// way, in turn, or undefined once one of them doesn't have the line.
export function through(moves: readonly Step[], number: number): number | undefined {
  let at = number;

  for (const [hunks, step] of moves) {
    const next = step(hunks, at);

    if (next === undefined) {
      return undefined;
    }

    at = next;
  }

  return at;
}

// Where a line of a version is in another: between two of its lines, by their numbers, or at one, which
// both are then. Before the first line is 0, and after the last, the number the next would have.
export interface Between {
  before: number;
  after: number;
}

// The number of the line the hunk goes from, by that of the one it goes to, of each line it keeps, and
// of the lines just before it and after it.
function keptBy(hunk: Hunk): (readonly [old: number, added: number])[] {
  const { oldBefore, newBefore, oldAfter, newAfter } = spanOf(hunk);
  const kept: (readonly [number, number])[] = [[oldBefore, newBefore]];
  let old = oldBefore;
  let added = newBefore;

  for (const { kind } of hunk.lines) {
    old += kind === "added" ? 0 : 1;
    added += kind === "removed" ? 0 : 1;

    if (kind === "context") {
      kept.push([old, added]);
    }
  }

  return [...kept, [oldAfter + 1, newAfter + 1]];
}

// Where the version a diff goes to has what's between the lines of the version it goes from, by the
// diff's hunks: between the nearest lines either side of it that they keep, those two or ones further
// on.
export function betweenKept(hunks: readonly Hunk[], { before, after }: Between): Between {
  const kept = hunks.flatMap(keptBy);

  // The lines kept, with the one at the number, if that is, which none of the hunks may have.
  function keptWith(number: number): (readonly [old: number, added: number])[] {
    const added = forward(hunks, number);

    return added === undefined ? kept : [...kept, [number, added]];
  }

  return {
    before: Math.max(...keptWith(before).flatMap(([old, added]) => (old <= before ? [added] : []))),
    after: Math.min(...keptWith(after).flatMap(([old, added]) => (old >= after ? [added] : []))),
  };
}
