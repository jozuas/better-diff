import { expect, test } from "vitest";

import type { ThreadPosition } from "../shared/pull-threads";
import { commit } from "../test/commits";
import { threadPlaces } from "../test/pull-places";
import { lines, pulled, put } from "../test/pulled";
import { inRepository, makeUnreadable, runGit, writeFile } from "../test/repository";
import { at, binary, nowhere, on, onLeft, onRight, path, ref } from "../test/thread-examples";

// A thread on lines of the pull request's commit up to its fifth.
function fromLine(line: number): ThreadPosition {
  return { ...onRight(5), now: { line: 5, start: { line, side: "RIGHT" } } };
}

test("a thread on several lines is on them from the first to the last in each version that has both, from the first in HEAD where the worktree no longer has it, and else from what has its place", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(8) }, { [path]: lines(9) });
    const inHead = lines(9, { 1: "changed" });
    const now = lines(9, { 1: "changed", 2: "changed" });

    writeFile(repository, path, inHead);
    commit(repository, "Head");
    writeFile(repository, path, now);

    const last = { side: "new", ...at(now, 5) } as const;
    const lastInHead = { side: "old", ...at(inHead, 5) } as const;
    const second = { side: "old", ...at(inHead, 2) } as const;
    const third = { side: "old", ...at(inHead, 3) } as const;

    // The last few, of which the second is the first that's changed.
    const was = [2, 3, 4, 5].map((line) => ({ text: String(line), isKept: line > 2 }));
    const change = { how: "changed", instead: [], was } as const;

    await expect(
      threadPlaces(repository, pull, [fromLine(3), fromLine(2), fromLine(1)]),
    ).resolves.toStrictEqual([
      on([
        { ...last, start: { side: "new", ...at(now, 3) } },
        { ...lastInHead, start: third },
      ]),
      {
        ...on([
          { ...last, start: second },
          { ...lastInHead, start: second },
        ]),
        change: { ...change, by: "uncommitted" },
      },
      {
        ...on([
          { ...last, start: { side: "new", ...at(now, 1) } },
          { ...lastInHead, start: { side: "old", ...at(inHead, 1) } },
        ]),
        change: { ...change, by: "unpushed" },
      },
    ]);
  });
});

test("a thread from a line the pull request removed to one it added starts on the line of the merge base, where nothing after that has it, though its number's higher there", async () => {
  await inRepository(async (repository) => {
    const before = `${lines(5)}removed\nlast\n`;
    const after = "added\nlast\n";
    const { base, head } = pulled(repository, { [path]: before }, { [path]: after });
    const reviewBase = { ref, commit: base };
    const start = { line: 6, side: "LEFT" as const };
    const outdated = { line: 1, start };
    const inBase = { side: "old", ...at(before, 6), base: reviewBase } as const;

    const placed = on([
      { side: "new", ...at(after, 1), start: inBase },
      { side: "old", ...at(after, 1), start: inBase },
    ]);

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, [
        { ...onRight(1), now: outdated },
        { ...onRight(1), now: null, made: { commit: head, ...outdated } },
      ]),
    ).resolves.toStrictEqual([placed, placed]);
    await expect(
      threadPlaces(repository, { base, head }, [{ ...onRight(1), now: outdated }]),
    ).resolves.toStrictEqual([
      on([
        { side: "new", ...at(after, 1) },
        { side: "old", ...at(after, 1) },
      ]),
    ]);
  });
});

test("a thread whose first line is on another file here than its last, as once both its old and its new path have one, is on the last alone", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(
      repository,
      { [path]: lines(20) },
      { [path]: undefined, "b.txt": lines(21) },
    );

    writeFile(repository, path, lines(20));
    commit(repository, "Both");

    await expect(
      threadPlaces(repository, { base, head }, [
        { ...onRight(5, "b.txt"), now: { line: 5, start: { line: 2, side: "LEFT" } } },
      ]),
    ).resolves.toStrictEqual([
      on(
        [
          { side: "new", ...at(lines(21), 5) },
          { side: "old", ...at(lines(21), 5) },
        ],
        "b.txt",
      ),
    ]);
  });
});

test("a thread's line can't be read where its file is binary in its commit, or here, or its changes can't be read, or HEAD has no commit", async () => {
  await inRepository(async (repository) => {
    const files = { [path]: binary, "b.txt": lines(3), "c.txt": lines(3) };
    const changed = { [path]: Buffer.from("2\0\n"), "b.txt": lines(4), "c.txt": lines(4) };
    const pull = pulled(repository, files, changed);

    put(repository, { "b.txt": binary });
    commit(repository, "Binary");
    writeFile(repository, "c.txt", lines(5));
    makeUnreadable(repository, "c.txt");

    const threads = [
      { ...onRight(1), made: { commit: pull.base, line: 1, start: null } },
      onRight(1, "b.txt"),
      onRight(1, "c.txt"),
    ];

    await expect(threadPlaces(repository, pull, threads)).resolves.toStrictEqual([
      nowhere("unread"),
      nowhere("unread", null),
      nowhere("unread", null),
    ]);
    runGit(repository, ["checkout", "--quiet", "--orphan", "another"]);
    await expect(threadPlaces(repository, pull, threads)).resolves.toStrictEqual(
      threads.map(() => nowhere("unread", null)),
    );
  });
});

test("a thread on the merge base's side, whose line isn't there, can't be told to be gone where the pull request has the file as a binary one", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(9) }, { [path]: binary });
    const made = { commit: head, line: 5, start: null };

    await expect(
      threadPlaces(repository, { base, head }, [{ ...onLeft(5), made, text: "another" }]),
    ).resolves.toStrictEqual([nowhere("unread")]);
  });
});

test("a thread is on no line of a file staged as a binary one, and on HEAD's alone where only the worktree has it as one", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(3) }, { [path]: lines(4) });

    writeFile(repository, path, binary);
    runGit(repository, ["add", path]);

    await expect(threadPlaces(repository, pull, [onRight(4), onLeft(3)])).resolves.toStrictEqual([
      nowhere("gone"),
      nowhere("gone"),
    ]);
    runGit(repository, ["reset", "--quiet"]);
    await expect(threadPlaces(repository, pull, [onRight(4), onLeft(3)])).resolves.toStrictEqual([
      on([{ side: "old", ...at(lines(4), 4) }]),
      on([{ side: "old", ...at(lines(4), 3) }]),
    ]);
  });
});
