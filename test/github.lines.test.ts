import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, hashOf } from "./commits";
import { answered, readPull, readThread, refused, withPull } from "./github-asking";
import { documents } from "./github-documents";
import { hunkTo } from "./github-lines";
import { lines } from "./lines";
import { inDirectory, inRepository, runGit, timeout, writeFile } from "./repository";

const body = "Why?";

test.each([
  ["a line that's changed", { line: 5 }],
  ["one three lines from a change, on the left", { line: 8, side: "LEFT" }],
  ["several of one hunk", { startLine: 4, line: 6 }],
  ["several across two hunks", { startLine: 5, line: 30 }],
  ["several from the left to the right", { startLine: 5, startSide: "LEFT", line: 5 }],
  [
    "several from the right to the left",
    { startLine: 6, startSide: "RIGHT", line: 5, side: "LEFT" },
  ],
])("a comment can be on %s", async (_, on) => {
  await withPull(async ({ github, url, start }) => {
    await start([{ path: "a.txt", body, ...on }]);

    expect(github.reviews(url)).toMatchObject([{ comments: [{ path: "a.txt", body, ...on }] }]);
  });
});

test.each([
  ["a line four lines from a change", { line: 9 }, "Line"],
  ["one the file hasn't", { line: 41 }, "Line"],
  ["several that start outside the hunks", { startLine: 15, line: 30 }, "Line"],
  ["a file the pull request doesn't change", { path: "b.txt", line: 1 }, "Path"],
])("a review with a comment on %s is refused, and none of it kept", async (_, on, what) => {
  await withPull(async ({ github, url, id }) => {
    const threads = [
      { path: "a.txt", line: 5, body },
      { path: "a.txt", body, ...on },
    ];

    await expect(refused(documents.start, { input: { pullRequestId: id, threads } })).resolves.toBe(
      `UNPROCESSABLE: ${what} could not be resolved`,
    );
    expect(github.reviews(url)).toStrictEqual([]);
  });
});

test.each(["old.txt", "new.txt"])(
  "a comment on the left of a renamed file can name it %s",
  async (path) => {
    await withPull(async ({ github, repository, url, start }) => {
      writeFile(repository, "old.txt", lines([1, 2, 3]));
      commit(repository);
      runGit(repository, ["branch", "--force", "main", "HEAD"]);
      runGit(repository, ["mv", "old.txt", "new.txt"]);
      writeFile(repository, "new.txt", lines([1, 2]));
      commit(repository);

      await start([{ path, line: 3, side: "LEFT", body }]);

      expect(github.reviews(url)).toMatchObject([
        { comments: [{ path: "new.txt", side: "LEFT", line: 3 }] },
      ]);
    });
  },
);

test("a thread moves with its line once the branch does, and has no place once its line's gone", async () => {
  await withPull(async ({ repository, start }) => {
    await start([{ path: "a.txt", line: 30, startLine: 28, body }]);

    await expect(readThread()).resolves.toMatchObject({
      isOutdated: false,
      startDiffSide: "RIGHT",
      comments: { nodes: [{ line: 30, startLine: 28, originalLine: 30 }] },
    });

    writeFile(repository, "a.txt", `first\n${lines([5, 30])}`);
    runGit(repository, ["add", "--all"]);
    runGit(repository, ["mv", "a.txt", "moved.txt"]);
    commit(repository);

    await expect(readThread()).resolves.toMatchObject({
      isOutdated: false,
      comments: { nodes: [{ path: "moved.txt", line: 31, startLine: 29, originalLine: 30 }] },
    });

    writeFile(repository, "moved.txt", lines([5]));
    commit(repository);

    await expect(readThread()).resolves.toMatchObject({
      isOutdated: true,
      comments: { nodes: [{ line: null, startLine: null, originalLine: 30 }] },
    });
  });
});

test("a comment made on GitHub's own page can be on a file, or a line the diff doesn't show", async () => {
  await withPull(async ({ github, url }) => {
    github.review(url, {
      author: "bob",
      threads: [
        { path: "a.txt", subjectType: "FILE", body },
        { path: "a.txt", line: 15, body },
        { path: "a.txt", line: 5, body },
      ],
    });

    const { threads } = await readPull();

    expect(threads).toMatchObject([
      {
        subjectType: "FILE",
        isOutdated: false,
        comments: { nodes: [{ line: null, diffHunk: "" }] },
      },
      {
        subjectType: "LINE",
        isOutdated: true,
        comments: { nodes: [{ line: 15, diffHunk: "" }] },
      },
      {
        subjectType: "LINE",
        isOutdated: false,
        startDiffSide: null,
        comments: {
          nodes: [
            {
              line: 5,
              startLine: null,
              diffHunk: "@@ -2,7 +2,7 @@ line 1\n line 2\n line 3\n line 4\n-line 5\n+changed 5",
            },
          ],
        },
      },
    ]);
  });
});

test("a fork's pull request has the fork's commits, and those its branch had before it was pushed anew", async () => {
  await withPull(async ({ github, repository }) => {
    await inDirectory(async (fork) => {
      runGit(repository, ["clone", "--quiet", "--bare", repository, fork]);
      github.open({
        directory: repository,
        number: 2,
        head: "fix-login",
        fork: { repository: "grace/app", directory: fork },
      });

      const before = hashOf(repository, "HEAD");

      writeFile(repository, "a.txt", lines([20]));
      runGit(repository, ["commit", "--quiet", "--amend", "--all", "--message", "Anew"]);
      runGit(repository, ["push", "--quiet", "--force", fork, "HEAD:fix-login"]);

      const pull = await answered(documents.read, { owner: "ada", name: "app", number: 2 });
      const threads = [{ path: "a.txt", line: 5, body }];

      expect(pull.head).toBe(hashOf(repository, "HEAD"));
      expect(hashOf(repository, "refs/pull/2/head")).toBe(pull.head);
      await expect(
        answered(documents.start, {
          input: { pullRequestId: pull.id, commitOID: before, threads },
        }),
      ).resolves.toMatchObject({ commit: { oid: before } });
    });
  });
});

type Edit = "kept" | "removed" | "added";

// What becomes of each line of a file.
const edits = fc.array(
  fc.oneof(
    { weight: 4, arbitrary: fc.constant<Edit>("kept") },
    { weight: 1, arbitrary: fc.constantFrom<Edit[]>("removed", "added") },
  ),
  { minLength: 1, maxLength: 30 },
);

// The lines there without those with the edit, each numbered as it's made.
function without(made: readonly Edit[], absent: Edit): number[] {
  return made.flatMap((edit, at) => (edit === absent ? [] : [at]));
}

// Whether the line is changed, or has a change at most three lines before or after it.
function isNear(made: readonly Edit[], at: number): boolean {
  return [made.slice(0, at + 1).toReversed(), made.slice(at)].some((from) =>
    from.slice(0, 4).some((edit) => edit !== "kept"),
  );
}

// Each side, and the edit that has a line not be there.
const sides = [
  ["LEFT", "added"],
  ["RIGHT", "removed"],
] as const;

// The lines each side has in the hunks of a diff that makes the edits.
function shownBy(repository: string, made: readonly Edit[]): number[][] {
  const [from = "", to = ""] = sides.map(([, absent]) => {
    writeFile(repository, "a.txt", `${without(made, absent).join("\n")}\n`);

    return commit(repository);
  });

  return sides.map(([side, absent]) =>
    without(made, absent).filter(
      (_, index) =>
        hunkTo(repository, [from, to], { path: "a.txt", side, line: index + 1 })?.hunk !==
        undefined,
    ),
  );
}

test(
  "the lines in a diff's hunks are those changed, and up to three on either side",
  async () => {
    await fc.assert(
      fc.asyncProperty(edits, async (made) => {
        await inRepository(async (repository) => {
          await Promise.resolve();

          expect(shownBy(repository, made)).toStrictEqual(
            sides.map(([, absent]) => without(made, absent).filter((at) => isNear(made, at))),
          );
        });
      }),
      { numRuns: 20 },
    );
  },
  timeout,
);
