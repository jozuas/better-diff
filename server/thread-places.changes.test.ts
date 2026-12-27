import { expect, test } from "vitest";

import type { ThreadChange, ThreadPosition } from "../shared/pull-threads";
import { placeRemoved } from "../shared/removed";
import type { CommentTarget } from "../shared/review";
import { commit, hashOf } from "../test/commits";
import { threadPlaces } from "../test/pull-places";
import { lines, pulled } from "../test/pulled";
import { deleteFile, inRepository, runGit, writeFile } from "../test/repository";
import { at, nowhere, on, onLeft, onRight, path, ref } from "../test/thread-examples";

const pulledLines = lines(9, { 5: "five" });

function was(...texts: string[]) {
  return texts.map((text) => ({ text, isKept: false }));
}

// The change of a line that's removed, with its number as its text, by what, and what's in its place.
function removed(line: number, by: ThreadChange["by"], instead: CommentTarget[]) {
  return { how: "removed", by, instead, was: was(String(line)) } as const;
}

// A thread on lines of the pull request's commit, from the one to the other.
function onLines(first: number, last: number): ThreadPosition {
  return { ...onRight(last), now: { line: last, start: { line: first, side: "RIGHT" } } };
}

test("a thread whose line's been changed says whether that's committed, and whether it's pushed, and shows under the last of the lines that have its place in each version without it", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });
    const fixed = lines(9, { 5: "one\ntwo" });
    const more = lines(9, { 5: "one\nthree\nfour" });
    const change = { how: "changed", was: was("five") } as const;

    writeFile(repository, path, fixed);
    await expect(threadPlaces(repository, pull, [onRight(5)])).resolves.toStrictEqual([
      {
        ...on([{ side: "old", ...at(pulledLines, 5) }]),
        change: {
          ...change,
          by: "uncommitted",
          instead: [{ path, side: "new", ...at(fixed, 6) }],
        },
        order: placeRemoved(4, 1),
      },
    ]);

    commit(repository, "Fix");
    writeFile(repository, path, more);
    await expect(threadPlaces(repository, pull, [onRight(5)])).resolves.toStrictEqual([
      {
        ...on([]),
        change: {
          ...change,
          by: "unpushed",
          instead: [
            { path, side: "new", ...at(more, 7) },
            { path, side: "old", ...at(fixed, 6) },
          ],
        },
        order: 7,
      },
    ]);
  });
});

test("a thread on a line only the pull request has yet says that it isn't pulled, and one on a line that either could have changed doesn't say which", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });
    const made = { commit: head, line: 5, start: null };

    runGit(repository, ["checkout", "--quiet", "--detach", base]);

    const instead = [
      { path, side: "new", ...at(lines(9), 5) },
      { path, side: "old", ...at(lines(9), 5) },
    ] as const;

    const change = { how: "changed", was: was("five"), instead } as const;

    await expect(threadPlaces(repository, { base, head }, [onRight(5)])).resolves.toStrictEqual([
      { ...on([]), change: { ...change, by: "unpulled" }, order: 5 },
    ]);

    writeFile(repository, "b.txt", "");
    commit(repository, "Another");
    await expect(threadPlaces(repository, { base, head }, [onRight(5)])).resolves.toStrictEqual([
      { ...on([]), change: { ...change, by: null }, order: 5 },
    ]);
    await expect(
      threadPlaces(repository, { base, head: hashOf(repository, "HEAD") }, [
        { ...onRight(5), made, text: "five" },
      ]),
    ).resolves.toStrictEqual([{ ...on([]), change: { ...change, by: null }, order: 5 }]);
  });
});

test("a thread whose line's removed shows under the line before it, or at the start of the file, its first, and is gone once the file has no lines", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });
    const left = "2\n3\n4\n";
    const threads = [onRight(1), onRight(5), onRight(9)];

    writeFile(repository, path, left);
    commit(repository, "Remove");

    function under(line: number, text: string) {
      return {
        ...on([]),
        change: {
          how: "removed",
          by: "unpushed",
          instead: [
            { path, side: "new", ...at(left, line) },
            { path, side: "old", ...at(left, line) },
          ],
          was: was(text),
        },
        order: line,
      };
    }

    await expect(threadPlaces(repository, pull, threads)).resolves.toStrictEqual([
      under(1, "1"),
      under(3, "five"),
      under(3, "9"),
    ]);

    writeFile(repository, path, "");
    commit(repository, "Empty");
    await expect(threadPlaces(repository, pull, threads)).resolves.toStrictEqual(
      threads.map(() => nowhere("gone")),
    );
  });
});

test("a thread is on a line of the merge base, or of HEAD, that the versions after that don't have, and where the file's there without it, on none, but shows where it was", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(5) }, { [path]: lines(4) });

    writeFile(repository, path, lines(4, { 1: "changed" }));
    commit(repository, "Head");
    deleteFile(repository, path);

    const reviewBase = { ref, commit: base };

    function inBase(line: number) {
      return { side: "old" as const, ...at(lines(5), line), base: reviewBase };
    }

    const now = lines(4, { 1: "changed" });
    const inHead = { side: "old", ...at(now, 2) } as const;
    const first = { path, side: "old", ...at(now, 1) } as const;
    const last = { path, side: "old", ...at(now, 4) } as const;

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, [onLeft(5), onRight(1), onRight(2)]),
    ).resolves.toStrictEqual([
      { ...on([inBase(5)]), order: placeRemoved(0, 5) },
      {
        ...on([inBase(1)]),
        change: removed(1, "unpushed", [first]),
        order: placeRemoved(0, 1),
      },
      {
        ...on([inHead, inBase(2)]),
        change: removed(2, "uncommitted", []),
        order: placeRemoved(0, 2),
      },
    ]);
    await expect(
      threadPlaces(repository, { base, head }, [onLeft(5), onRight(1), onRight(2)]),
    ).resolves.toStrictEqual([
      { ...on([]), change: removed(5, null, [last]), order: 1 },
      { ...on([]), change: removed(1, "unpushed", [first]), order: 1 },
      { ...on([inHead]), change: removed(2, "uncommitted", []), order: placeRemoved(0, 2) },
    ]);
  });
});

test("a thread is on HEAD's line while its file's deletion isn't committed", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });

    deleteFile(repository, path);
    await expect(threadPlaces(repository, pull, [onRight(5)])).resolves.toStrictEqual([
      {
        ...on([{ side: "old", ...at(pulledLines, 5) }]),
        change: { how: "removed", by: "uncommitted", instead: [], was: was("five") },
        order: placeRemoved(0, 5),
      },
    ]);
  });
});

test("a thread on several lines has changed where any of them has, or others are among them, and they're removed once none is left, and nothing has their place", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });
    const now = "1\n2\n3\nadded\n4\n8\n9\n";

    writeFile(repository, path, now);
    commit(repository, "Fix");

    const places = await threadPlaces(repository, { base, head }, [
      onLines(1, 3),
      onLines(3, 4),
      onLines(2, 6),
      onLines(5, 7),
    ]);

    function from(line: number, first: number) {
      const start = at(now, first);

      return [
        { path, side: "new", ...at(now, line), start: { side: "new", ...start } },
        { path, side: "old", ...at(now, line), start: { side: "old", ...start } },
      ] as const;
    }

    const change = { how: "changed", by: "unpushed" } as const;

    expect(places).toStrictEqual([
      { kind: "lines", on: from(3, 1) },
      {
        kind: "lines",
        on: from(5, 3),
        change: {
          ...change,
          instead: [],
          was: [
            { text: "3", isKept: true },
            { text: "4", isKept: true },
          ],
        },
      },
      {
        kind: "lines",
        on: [],
        change: {
          ...change,
          instead: from(5, 2),
          was: [
            { text: "3", isKept: true },
            { text: "4", isKept: true },
            { text: "five", isKept: false },
            { text: "6", isKept: false },
          ],
        },
        order: 5,
      },
      {
        kind: "lines",
        on: [],
        change: {
          how: "removed",
          by: "unpushed",
          instead: [
            { path, side: "new", ...at(now, 5) },
            { path, side: "old", ...at(now, 5) },
          ],
          was: was("five", "6", "7"),
        },
        order: 5,
      },
    ]);
  });
});

test("a thread on several lines that are all removed has changed while one added among them since is left, and they're removed once that's gone too", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });

    writeFile(repository, path, lines(9, { 5: "added\nfive" }));
    commit(repository, "Add");
    writeFile(repository, path, "1\n2\n3\nadded\n6\n7\n8\n9\n");
    await expect(threadPlaces(repository, pull, [onLines(4, 5)])).resolves.toMatchObject([
      { change: { how: "changed", was: was("4", "five") }, order: placeRemoved(4, 1) },
    ]);

    writeFile(repository, path, "1\n2\n3\n6\n7\n8\n9\n");
    await expect(threadPlaces(repository, pull, [onLines(4, 5)])).resolves.toMatchObject([
      { change: { how: "removed", was: was("4", "five") }, order: placeRemoved(3, 2) },
    ]);
  });
});

test("a thread on several lines from the file's first has changed where that's removed, which leaves the others the numbers of those before them", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });

    writeFile(repository, path, "2\n3\n4\n");

    await expect(threadPlaces(repository, pull, [onLines(1, 3)])).resolves.toMatchObject([
      {
        change: {
          how: "changed",
          was: [
            { text: "1", isKept: false },
            { text: "2", isKept: true },
            { text: "3", isKept: true },
          ],
        },
      },
    ]);
  });
});

test("a line the pull request itself removes hasn't changed since, but one of its left side has where only uncommitted changes, or none of the versions here, lack it", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: pulledLines });
    const reviewBase = { ref: "refs/remotes/origin/main", commit: pull.base };

    writeFile(repository, path, lines(9, { 5: "five", 7: "seven" }));

    const places = await threadPlaces(repository, { ...pull, reviewBase }, [onLeft(5), onLeft(7)]);

    expect(places).toMatchObject([
      { order: placeRemoved(4, 1) },
      { change: { by: "uncommitted" }, order: placeRemoved(6, 1) },
    ]);
    expect(places[0]).not.toHaveProperty("change");
    await expect(threadPlaces(repository, pull, [onLeft(5)])).resolves.toMatchObject([
      { on: [], change: { how: "changed", by: null }, order: 5 },
    ]);
  });
});
