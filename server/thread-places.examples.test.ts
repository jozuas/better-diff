import { expect, test } from "vitest";

import { commit } from "../test/commits";
import { threadPlaces } from "../test/pull-places";
import { lines, meanwhile, pulled, put } from "../test/pulled";
import { deleteFile, inRepository, runGit, writeFile } from "../test/repository";
import { at, binary, nowhere, on, onLeft, onRight, path, ref } from "../test/thread-examples";

test("a thread whose text isn't its line's in the pull request, as in the moments after a push, is on the line of the commit it was made on, and one whose text differs only in whitespace is on its line there", async () => {
  await inRepository(async (repository) => {
    const { base, head: commitMade } = pulled(
      repository,
      { [path]: lines(9) },
      { [path]: lines(9, { 5: "five" }) },
    );

    const now = lines(9, { 1: "0\n1", 5: "five", 7: "\tseven\r" });

    writeFile(repository, path, now);

    const head = commit(repository, "Push");
    const made = { commit: commitMade, line: 5, start: null };

    await expect(
      threadPlaces(repository, { base, head }, [
        { ...onRight(5), made, text: "five" },
        { ...onRight(6), made: { ...made, line: 1 }, text: "five" },
        { ...onRight(8), made: null, text: "seven" },
        { ...onRight(8), made: null, text: null },
        { ...onRight(5), made: { ...made, line: 6 }, text: "five" },
        { ...onRight(12), made, text: null },
      ]),
    ).resolves.toStrictEqual([
      on([
        { side: "new", ...at(now, 6) },
        { side: "old", ...at(now, 6) },
      ]),
      on([
        { side: "new", ...at(now, 6) },
        { side: "old", ...at(now, 6) },
      ]),
      on([
        { side: "new", ...at(now, 8) },
        { side: "old", ...at(now, 8) },
      ]),
      on([
        { side: "new", ...at(now, 8) },
        { side: "old", ...at(now, 8) },
      ]),
      nowhere("gone"),
      on([
        { side: "new", ...at(now, 6) },
        { side: "old", ...at(now, 6) },
      ]),
    ]);
  });
});

test("a thread whose line can't be found as a commit it was on isn't here says so, and one is still found by the other commit", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(9) }, { [path]: lines(10) });
    const away = "1".repeat(40);
    const outdated = { ...onRight(1), now: null };

    const found = on([
      { side: "new", ...at(lines(10), 1) },
      { side: "old", ...at(lines(10), 1) },
    ]);

    const positions = [
      { ...outdated, made: null },
      { ...outdated, made: { commit: away, line: 1, start: null } },
      { ...outdated, made: { commit: head, line: 1, start: null } },
      { ...outdated, side: "LEFT" as const, made: { commit: away, line: 1, start: null } },
      { ...onRight(1), made: { commit: away, line: 1, start: null } },
      { ...onRight(1), made: { commit: base, line: 1, start: null } },
      { ...onRight(1), made: { commit: away, line: 1, start: null }, text: "another" },
    ];

    await expect(threadPlaces(repository, { base, head }, positions)).resolves.toStrictEqual([
      nowhere("missing"),
      nowhere("missing"),
      found,
      nowhere("missing"),
      found,
      found,
      nowhere("missing"),
    ]);
    await expect(threadPlaces(repository, { base, head: away }, positions)).resolves.toStrictEqual([
      nowhere("missing", null),
      nowhere("missing", null),
      found,
      nowhere("missing", null),
      nowhere("missing", null),
      found,
      nowhere("missing", null),
    ]);
  });
});

test("a thread on a file as a whole is on none of its lines, and says which file it is here, and one on a file that isn't here says so", async () => {
  await inRepository(async (repository) => {
    const { base } = pulled(repository, { [path]: lines(9) }, {});

    put(repository, { [path]: undefined, "b.txt": lines(10), "new.txt": lines(3) });

    const head = commit(repository, "Rename");
    const onFile = { isFile: true, now: null };

    runGit(repository, ["checkout", "--quiet", "--detach", base]);
    runGit(repository, ["mv", path, "c.txt"]);

    await expect(
      threadPlaces(repository, { base, head }, [
        { ...onRight(1, "b.txt"), ...onFile },
        { ...onLeft(1, "b.txt"), ...onFile },
        { ...onRight(1, "new.txt"), ...onFile },
        onRight(1, "new.txt"),
        { ...onRight(1, "gone.txt"), made: { commit: base, line: 1, start: null }, now: null },
      ]),
    ).resolves.toStrictEqual([
      nowhere("file", "c.txt"),
      nowhere("file", "c.txt"),
      nowhere("file", null),
      nowhere("noFile", null),
      nowhere("noFile", null),
    ]);
  });
});

test("a thread is on a line of the merge base, or of HEAD, that the versions after that don't have, and on none where the file's there without it", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(5) }, { [path]: lines(4) });

    writeFile(repository, path, lines(4, { 1: "changed" }));
    commit(repository, "Head");
    deleteFile(repository, path);

    const reviewBase = { ref, commit: base };

    function inBase(line: number) {
      return { side: "old" as const, ...at(lines(5), line), base: reviewBase };
    }

    const inHead = { side: "old", ...at(lines(4, { 1: "changed" }), 2) } as const;

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, [onLeft(5), onRight(1), onRight(2)]),
    ).resolves.toStrictEqual([on([inBase(5)]), on([inBase(1)]), on([inHead, inBase(2)])]);
    await expect(
      threadPlaces(repository, { base, head }, [onLeft(5), onRight(1), onRight(2)]),
    ).resolves.toStrictEqual([nowhere("gone"), nowhere("gone"), on([inHead])]);
  });
});

test("a thread on a file moved since, by the pull request, by HEAD and by the uncommitted changes, is on its line at the path each of those has it at", async () => {
  await inRepository(async (repository) => {
    const first = pulled(repository, { [path]: lines(20) }, { [path]: lines(21) });
    const { base, head: made } = first;

    put(repository, { [path]: undefined, "b.txt": lines(21, { 21: "x" }) });

    const head = commit(repository, "Rename");

    runGit(repository, ["checkout", "--quiet", "--detach", made]);
    runGit(repository, ["mv", path, "c.txt"]);
    commit(repository, "Rename here");
    runGit(repository, ["mv", "c.txt", "d.txt"]);
    writeFile(repository, "d.txt", `0\n${lines(21)}`);

    const reviewBase = { ref, commit: base };

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, [
        onRight(20, "b.txt"),
        onLeft(20, "b.txt"),
        { ...onRight(1, "b.txt"), now: null, made: { commit: made, line: 21, start: null } },
      ]),
    ).resolves.toStrictEqual([
      on(
        [
          { side: "new", ...at(`0\n${lines(21)}`, 21) },
          { side: "old", ...at(lines(21), 20) },
          { side: "old", ...at(lines(20), 20), base: reviewBase },
        ],
        "d.txt",
      ),
      on(
        [
          { side: "new", ...at(`0\n${lines(21)}`, 21) },
          { side: "old", ...at(lines(21), 20) },
          { side: "old", ...at(lines(20), 20), base: reviewBase },
        ],
        "d.txt",
      ),
      on(
        [
          { side: "new", ...at(`0\n${lines(21)}`, 22) },
          { side: "old", ...at(lines(21), 21) },
        ],
        "d.txt",
      ),
    ]);
  });
});

test("a thread's file is here where only the merge base has it, or only the index, or the worktree", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(
      repository,
      { [path]: lines(9), "deleted.txt": lines(9) },
      { "staged.txt": lines(3), "untracked.txt": lines(3) },
    );

    runGit(repository, ["checkout", "--quiet", "--detach", base]);
    deleteFile(repository, "deleted.txt");
    commit(repository, "Delete");
    writeFile(repository, "staged.txt", lines(3));
    runGit(repository, ["add", "staged.txt"]);
    writeFile(repository, "untracked.txt", lines(3));

    const files = ["deleted.txt", "staged.txt", "untracked.txt"];
    const onFiles = files.map((file) => ({ ...onRight(1, file), isFile: true, now: null }));
    const reviewBase = { ref, commit: base };

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, onFiles),
    ).resolves.toStrictEqual(files.map((file) => nowhere("file", file)));
    await expect(threadPlaces(repository, { base, head }, onFiles)).resolves.toStrictEqual([
      nowhere("file", null),
      nowhere("file", "staged.txt"),
      nowhere("file", "untracked.txt"),
    ]);
  });
});

// A thread on several lines, from the one the pull request's merge base has at the number.
function from(line: number) {
  return { ...onRight(3), now: { line: 3, start: { side: "LEFT" as const, line } } };
}

test("a thread on several lines is on the last alone where the first isn't before it here, as one from the other side of GitHub's diff can be", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(
      repository,
      { [path]: lines(9) },
      { [path]: lines(9, { 9: "nine" }) },
    );

    const now = lines(9, { 9: "nine" });
    const last = at(now, 3);

    const alone = on([
      { side: "new", ...last },
      { side: "old", ...last },
    ]);

    function starting(line: number) {
      return on([
        { side: "new", ...last, start: { side: "new", ...at(now, line) } },
        { side: "old", ...last, start: { side: "old", ...at(now, line) } },
      ]);
    }

    await expect(
      threadPlaces(repository, { base, head }, [from(2), from(3), from(4), from(9)]),
    ).resolves.toStrictEqual([starting(2), alone, alone, alone]);
  });
});

test("a thread isn't on the merge base's line of its number where the merge base has the file as a binary one, or has another that HEAD has moved there", async () => {
  await inRepository(async (repository) => {
    const five = lines(9, { 5: "five" });

    const { base, head } = pulled(
      repository,
      { [path]: lines(9), "b.bin": binary },
      { [path]: lines(9, { 1: "one" }), "b.txt": five, "b.bin": lines(3) },
    );

    deleteFile(repository, path);
    commit(repository, "Delete the first file");

    await expect(
      threadPlaces(repository, { base, head, reviewBase: { commit: base, ref } }, [
        onRight(5, "b.txt"),
        onRight(2, "b.bin"),
      ]),
    ).resolves.toStrictEqual([
      on(
        [
          { side: "new", ...at(five, 5) },
          { side: "old", ...at(five, 5) },
        ],
        "b.txt",
      ),
      on(
        [
          { side: "new", ...at(lines(3), 2) },
          { side: "old", ...at(lines(3), 2) },
        ],
        "b.bin",
      ),
    ]);
  });
});

test("a thread on a file the branch moves is on the merge base's line at the path it's moved to, though git takes the pull request's for another", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: "1\n" }, { [path]: lines(9) });

    deleteFile(repository, path);
    writeFile(repository, "b.txt", lines(9));
    commit(repository, "Move the file");

    const reviewBase = { commit: head, ref };

    await expect(
      threadPlaces(repository, { base, head, reviewBase }, [onLeft(1)]),
    ).resolves.toStrictEqual([
      on([{ side: "old", base: reviewBase, ...at(lines(9), 1) }], "b.txt"),
    ]);
  });
});

test("no thread has a place where HEAD moves as they're read, and each has once it's still", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(
      repository,
      { [path]: lines(9) },
      { [path]: lines(9, { 5: "five" }) },
    );

    meanwhile(repository, "status", `git update-ref HEAD ${base}`);

    await expect(threadPlaces(repository, { base, head }, [onRight(1)])).resolves.toStrictEqual([
      nowhere("unread", null),
    ]);
    await expect(threadPlaces(repository, { base, head }, [onRight(1)])).resolves.toMatchObject([
      { kind: "lines" },
    ]);
  });
});
