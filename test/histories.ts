import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";

import { runGit } from "./repository";

// A commit of a history, whose other commits are named by their places in it: its parents, which
// come before it, and when it was committed, in seconds since 1970.
export interface Planned {
  parents: readonly number[];
  committed: number;
}

// The history with each commit's parents given by how many places before it they are, those before
// the first commit left out.
function placed(
  commits: readonly { back: readonly number[]; committed: number }[],
): readonly Planned[] {
  return commits.map(({ back, committed }, index) => ({
    parents: back.map((places) => index - places).filter((parent) => parent >= 0),
    committed,
  }));
}

// A history of commits that mostly follow one another, with branches and merges among them, now and
// then one without a parent, and dates that tell little of which came first.
const plannedHistory = fc
  .array(
    fc.record({
      back: fc.oneof(
        {
          weight: 8,
          arbitrary: fc.uniqueArray(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 2 }),
        },
        { weight: 1, arbitrary: fc.constant([]) },
      ),
      committed: fc.integer({ min: 1000, max: 1009 }),
    }),
    { minLength: 2, maxLength: 9 },
  )
  .map(placed);

// The commit's place, with those of every commit it has in its history: none without a commit.
export function historyOf(history: readonly Planned[], index: number | null): Set<number> {
  const places = new Set(index === null ? [] : [index]);

  for (const place of places) {
    for (const parent of history[place]?.parents ?? []) {
      places.add(parent);
    }
  }

  return places;
}

// Two commits of a history, by their places.
export type Ends = readonly [number, number];

// The commits a group of the history lists, by the places of the two it's between.
export interface Group {
  to: number;
  not: number | null;
}

// The two commits in the places, the one the other has in its history first, if either has the
// other.
function inOrder(history: readonly Planned[], [one, other]: Ends): Ends | undefined {
  if (historyOf(history, other).has(one)) {
    return [one, other];
  }

  return historyOf(history, one).has(other) ? [other, one] : undefined;
}

// The places of the commits the one has in its history that the other hasn't.
export function since(history: readonly Planned[], one: number, other: number | null): number[] {
  const left = historyOf(history, other);

  return [...historyOf(history, one)].filter((place) => !left.has(place));
}

export interface Range {
  older: number;
  newer: number;
  parent: number | null;
  commits: number[];
}

// The range from one of the ends to the other: the commits the newer has that the older's first
// parent hasn't, where one of the two has the other in its history, and the group lists them all.
export function rangeIn(
  history: readonly Planned[],
  ends: Ends,
  { to, not }: Group,
): Range | undefined {
  const [older, newer] = inOrder(history, ends) ?? [];

  if (older === undefined || newer === undefined) {
    return undefined;
  }

  const parent = history[older]?.parents[0] ?? null;
  const listed = new Set(since(history, to, not));
  const commits = since(history, newer, parent);

  return commits.every((place) => listed.has(place))
    ? { older, newer, parent, commits }
    : undefined;
}

// A history, a group of its commits, and two commits, by their places.
export interface Asked {
  history: readonly Planned[];
  group: Group;
  ends: Ends;
}

export const askedRange: fc.Arbitrary<Asked> = plannedHistory.chain((history) => {
  const place = fc.nat({ max: history.length - 1 });

  return fc.record({
    history: fc.constant(history),
    group: fc.record({
      to: fc.oneof({ weight: 3, arbitrary: fc.constant(history.length - 1) }, place),
      not: fc.option(place),
    }),
    ends: fc.tuple(place, place),
  });
});

// A history whose commits follow the ones in the places given, one committed a second after another.
function following(parents: readonly (readonly number[])[]): Planned[] {
  return parents.map((places, index) => ({ parents: places, committed: 1000 + index }));
}

// A commit on the branch, 2, the base's next, 1, and its merge into the branch, 3, with a commit on
// it, 4.
const mergedBase = following([[], [0], [0], [2, 1], [3]]);

// A branch's commit, 1, a side branch's of it, 2, the branch's next, 3, the side branch's merge, 4,
// and a commit on it, 5.
const mergedSide = following([[], [0], [1], [1], [3, 2], [4]]);

// The base, 1, whose first commit, 0, a side branch's commit, 2, follows, a branch's merge of the two,
// 3, and a commit on it, 4.
const mergedOlder = following([[], [0], [0], [1, 2], [3]]);

// The base, 2, which merges two histories that have no commit in common, 0 and 1, and a branch's
// commit on the one, 3, and its merge of the other, 4.
const mergedUnrelated = following([[], [], [0, 1], [0], [3, 1]]);

// What's asked of the histories with a merge: the commits on either side of a merge of the base, or
// from it, of all the head's commits too, a branch with a merge of a side branch, across it, from
// after the side branch left, between the two sides, and past what's listed, one from the merge of
// a side branch that left the base before the branch did, and one across the merge of a history
// that has nothing in common with the branch's.
export const askedExamples: [Asked][] = [
  [{ history: mergedBase, group: { to: 4, not: 1 }, ends: [2, 3] }],
  [{ history: mergedBase, group: { to: 4, not: 1 }, ends: [4, 3] }],
  [{ history: mergedBase, group: { to: 4, not: null }, ends: [0, 4] }],
  [{ history: mergedSide, group: { to: 5, not: 0 }, ends: [1, 5] }],
  [{ history: mergedSide, group: { to: 5, not: 0 }, ends: [3, 5] }],
  [{ history: mergedSide, group: { to: 5, not: 0 }, ends: [2, 3] }],
  [{ history: mergedSide, group: { to: 3, not: 0 }, ends: [3, 5] }],
  [{ history: mergedOlder, group: { to: 4, not: 1 }, ends: [3, 4] }],
  [{ history: mergedUnrelated, group: { to: 4, not: 2 }, ends: [3, 4] }],
];

// The path of the file that the commit in the place adds, which no other changes.
export function fileOf(index: number): string {
  return `file-${index}`;
}

// What has `git fast-import` make the commit in the place: with the file it adds, and those of the
// commits in its history.
function imported(history: readonly Planned[], { parents, committed }: Planned, index: number) {
  const [first, ...merged] = parents;

  return [
    `commit refs/heads/commit-${index}`,
    `mark :${index + 1}`,
    `committer Test <test@example.com> ${committed} +0000`,
    `data <<END\nCommit ${index}\nEND`,
    ...(first === undefined ? [] : [`from :${first + 1}`]),
    ...merged.map((parent) => `merge :${parent + 1}`),
    ...[...historyOf(history, index)].map(
      (place) => `M 100644 inline ${fileOf(place)}\ndata <<END\n${place}\nEND`,
    ),
    "",
  ].join("\n");
}

// Has the repository have the history, and returns its commits' hashes, by their places.
export function makeHistory(repository: string, history: readonly Planned[]): string[] {
  const marks = join(repository, ".git", "history");

  runGit(
    repository,
    ["fast-import", "--quiet", `--export-marks=${marks}`],
    history.map((commit, index) => imported(history, commit, index)).join("\n"),
  );

  const hashes = new Map(
    readFileSync(marks, "utf8")
      .trim()
      .split("\n")
      .map((line) => {
        const [mark = "", hash = ""] = line.split(" ");

        return [Number(mark.slice(1)) - 1, hash];
      }),
  );

  return history.map((_, index) => hashes.get(index) ?? "");
}

// The hash of the commit in the place.
export function hashAt(hashes: readonly string[], place: number): string {
  const hash = hashes[place];

  if (hash === undefined) {
    throw new Error(`The history has no commit in place ${place}.`);
  }

  return hash;
}

// The commits a group lists, by the hashes of the two it's between.
interface Listed {
  to: string;
  not: string | null;
}

// The commits the group lists, of the history whose commits have the hashes.
export function listedOf(hashes: readonly string[], { to, not }: Group): Listed {
  return { to: hashAt(hashes, to), not: not === null ? null : hashAt(hashes, not) };
}
