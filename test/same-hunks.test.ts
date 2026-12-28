import * as fc from "fast-check";
import { expect, test } from "vitest";

import { carriedOver, nothingCarried } from "../client/runs";
import type { Carried } from "../client/runs";
import { readDiff } from "../server/diff";
import { inRepository, runGit, timeout, writeFile } from "./repository";
import type { Diff } from "./staging";

// What a file has in the index and in the worktree at a place where the two can differ.
interface Place {
  index: readonly string[];
  worktree: readonly string[];
}

type Version = keyof Place;

const path = "a.txt";

// The lines between any two of a file's places, before its first and after its last: too many for git to
// have two places' changes in one hunk, and the same everywhere, so that hunks can have all the same
// lines.
const between = Array.from({ length: 14 }, (_, index) => `line ${index + 1}`);

const lines = fc.array(fc.constantFrom("a", "b\r", "\té"), { maxLength: 2 });

const place: fc.Arbitrary<Place> = fc.record({ index: lines, worktree: lines });

function textOf(places: readonly Place[], version: Version): string {
  return [...places.flatMap((each) => [...between, ...each[version]]), ...between]
    .map((line) => `${line}\n`)
    .join("");
}

// The number in the index of the last line before the place at the index.
function lineBefore(places: readonly Place[], at: number): number {
  return places
    .slice(0, at)
    .reduce((count, each) => count + between.length + each.index.length, between.length);
}

// The index of the hunk with the change at the place.
function hunkAt({ hunks }: Diff, places: readonly Place[], at: number): number {
  const line = lineBefore(places, at);

  return hunks.findLastIndex(({ oldStart }) => oldStart <= line);
}

function placeAt(places: readonly Place[], at: number): Place {
  return places[at] ?? { index: [], worktree: [] };
}

// The places, each with what's there later of the version.
function changedIn(places: readonly Place[], later: readonly Place[], version: Version): Place[] {
  return places.map((each, index) => ({ ...each, [version]: placeAt(later, index)[version] }));
}

// What the hunk at the index is known by.
function knownAt({ known }: Carried<Diff["hunks"]>, index: number) {
  return known.hunks[index] ?? { key: "", name: "" };
}

function isChanged({ index, worktree }: Place): boolean {
  return index.join("\n") !== worktree.join("\n");
}

// A file's places as they were, one of which, at the index `at`, is a hunk's, and what's there of a
// version, or of both, later.
const change = fc
  .record({
    places: fc.array(place, { minLength: 1, maxLength: 4 }),
    later: fc.array(place, { minLength: 4, maxLength: 4 }),
    at: fc.nat(3),
    version: fc.constantFrom<Version>("index", "worktree"),
  })
  .map(({ places, later, at, version }) => ({ places, later, at: at % places.length, version }));

// Reads the diff of the file with what it has at the places, and then with what it has later, each
// carried over, as a view shows it.
async function shownBoth(
  before: readonly Place[],
  now: readonly Place[],
  check: (diffs: [Diff, Diff], shown: [Carried<Diff["hunks"]>, Carried<Diff["hunks"]>]) => void,
): Promise<void> {
  await inRepository(async (repository) => {
    async function read(places: readonly Place[]): Promise<Diff> {
      writeFile(repository, path, textOf(places, "index"));
      runGit(repository, ["add", "--", path]);
      writeFile(repository, path, textOf(places, "worktree"));

      const diff = await readDiff({ directory: repository, path, side: "unstaged" });

      return diff;
    }

    const first = await read(before);
    const next = await read(now);
    const shown = carriedOver<Diff["hunks"]>(nothingCarried("hunk"), first.hunks);

    check([first, next], [shown, carriedOver(shown, next.hunks)]);
  });
}

test(
  "whatever's edited elsewhere in the file, or staged there, a hunk stays the one it was, whichever others have the same lines",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        change.filter(({ places, at }) => isChanged(placeAt(places, at))),
        async ({ places, later, at, version }) => {
          const now = changedIn(places, later, version).with(at, placeAt(places, at));

          await shownBoth(places, now, ([first, next], [before, after]) => {
            const was = hunkAt(first, places, at);
            const is = hunkAt(next, now, at);

            expect(next.hunks[is]?.lines).toStrictEqual(first.hunks[was]?.lines);
            expect(after.known.hunks[is]).toBe(before.known.hunks[was]);
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);

test(
  "whatever's edited elsewhere in the file and staged there at once, a hunk with lines no other has stays the one it was",
  async () => {
    await fc.assert(
      fc.asyncProperty(change, async ({ places, later, at }) => {
        const own = { index: ["b"], worktree: ["own"] };
        const before = places.with(at, own);
        const now = later.slice(0, places.length).with(at, own);

        await shownBoth(before, now, ([first, next], [shown, after]) => {
          expect(after.known.hunks[hunkAt(next, now, at)]).toBe(
            shown.known.hunks[hunkAt(first, before, at)],
          );
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);

test(
  "a hunk whose lines are edited, or staged in part, is known by another name, and what shows it is still there, or gone with it the nearest",
  async () => {
    await fc.assert(
      fc.asyncProperty(change, lines, async ({ places, later, at, version }, others) => {
        const own = { index: ["old", "b"], worktree: ["own", "a"] };
        const changed = { ...own, [version]: ["changed", ...others] };
        const before = places.with(at, own);

        const now = changedIn(places, later, version).with(at, changed);

        await shownBoth(before, now, ([first, next], [shown, after]) => {
          const is = hunkAt(next, now, at);
          const { key } = knownAt(shown, hunkAt(first, before, at));
          const { name } = knownAt(after, is);

          expect(shown.known.hunks.map((hunk) => hunk.name)).not.toContain(name);
          expect([
            after.known.hunks.findIndex((hunk) => hunk.key === key),
            after.known.gone.get(key),
          ]).toContain(is);
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);
