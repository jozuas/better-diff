import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PlaceBetween } from "../shared/pull-threads";
import { commit, hashOf } from "../test/commits";
import { threadsBetween } from "../test/pull-places";
import { diffBy, onePath, pullWorld, uniqueVersions } from "../test/pull-world";
import type { Tree, Versions } from "../test/pull-world";
import { lines, pulled, put } from "../test/pulled";
import { inRepository, timeout, writeFile } from "../test/repository";
import { diffAlgorithm } from "../test/staging";
import { onRight, path } from "../test/thread-examples";
import { threadsOn } from "../test/threads-by-text";

// Two of the versions that are committed, or none and one, that a diff goes between.
const between = fc.constantFrom<[from: Tree | undefined, to: Tree]>(
  ["made", "pull"],
  ["pull", "made"],
  ["common", "head"],
  ["pull", "head"],
  [undefined, "head"],
);

// Where the diff between the two has the line with the text, which no other line of either has, where
// the two differ.
function placedByText(
  text: string,
  file: string,
  from: readonly string[] | undefined,
  to: readonly string[],
): PlaceBetween | undefined {
  if (from !== undefined && JSON.stringify(from) === JSON.stringify(to)) {
    return undefined;
  }

  if (to.includes(text)) {
    return { path: file, side: "new", line: to.indexOf(text) + 1 };
  }

  return from?.includes(text) === true
    ? { path: file, side: "old", line: from.indexOf(text) + 1 }
    : undefined;
}

// Where the diff between the two versions has the lines with the texts.
function placedIn(
  versions: Versions,
  [from, to]: readonly [from: Tree | undefined, to: Tree],
  file: string,
  texts: readonly string[],
): (PlaceBetween | undefined)[] {
  const older = from === undefined ? undefined : versions[from];

  return texts.map((text) => placedByText(text, file, older, versions[to]));
}

// The commits a diff between the two versions goes between.
function commitsBetween(
  commits: Readonly<Partial<Record<Tree, string>>>,
  [from, to]: readonly [from: Tree | undefined, to: Tree],
) {
  return { from: (from && commits[from]) ?? null, to: commits[to] ?? "" };
}

test(
  "a thread is on the line of a diff between two commits with its line's text, on the new side where the newer has it, and else on the old, whether or not HEAD has it",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        uniqueVersions(),
        onePath,
        diffAlgorithm,
        between,
        async (versions, paths, algorithm, trees) => {
          await inRepository(async (repository) => {
            diffBy(repository, algorithm);

            const file = paths.pull;
            const world = pullWorld(repository, versions, paths);
            const threads = threadsOn(versions, file, world);

            const commits = {
              common: hashOf(repository, "HEAD~1"),
              made: world.made,
              pull: world.head,
              head: hashOf(repository, "HEAD"),
            };

            const places = await threadsBetween(
              repository,
              world,
              commitsBetween(commits, trees),
              threads.map(({ position }) => position),
            );

            expect(places).toStrictEqual(
              placedIn(
                versions,
                trees,
                file,
                threads.flatMap(({ texts }) => texts.slice(-1)),
              ),
            );
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);

test("a thread is on its line at the path the diff lists its file at, though that's renamed in it, or since, and on none of a file the diff leaves as it is", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(
      repository,
      { [path]: lines(20), "c.txt": lines(5) },
      { [path]: lines(20, { 5: "five" }) },
    );

    put(repository, { [path]: undefined, "b.txt": lines(20, { 6: "six" }) });

    const fixed = commit(repository, "Rename and fix");

    put(repository, { "b.txt": undefined, "d.txt": lines(20) });
    commit(repository, "Rename again");

    const threads = [onRight(5), onRight(7), onRight(3, "c.txt")];

    await expect(
      threadsBetween(repository, pull, { from: pull.head, to: fixed }, threads),
    ).resolves.toStrictEqual([
      { path: "b.txt", side: "old", line: 5 },
      { path: "b.txt", side: "new", line: 7 },
      undefined,
    ]);
    await expect(
      threadsBetween(repository, pull, { from: fixed, to: hashOf(repository, "HEAD") }, threads),
    ).resolves.toStrictEqual([undefined, { path: "d.txt", side: "new", line: 7 }, undefined]);
  });
});

test("a thread on a line whose whitespace alone the diff changes is on its new side while that's hidden, and one that isn't found is in no diff", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(9, { 5: "a b" }) });

    writeFile(repository, path, lines(9, { 5: "\ta  b", 6: "six" }));

    const indenting = { from: pull.head, to: commit(repository, "Indent") };
    const threads = [onRight(5), onRight(12)];

    await expect(threadsBetween(repository, pull, indenting, threads)).resolves.toStrictEqual([
      { path, side: "old", line: 5 },
      undefined,
    ]);
    await expect(
      threadsBetween(repository, { ...pull, hideWhitespace: true }, indenting, threads),
    ).resolves.toStrictEqual([{ path, side: "new", line: 5 }, undefined]);
  });
});
