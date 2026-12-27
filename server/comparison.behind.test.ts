import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullCommits } from "../shared/comparison";
import type { PullRequest } from "../shared/pull-request";
import { branchAt, commit, hashOf, remoteBranch, startOn } from "../test/commits";
import { compare } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";

const pullRequest: PullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

function commits(repository: string, count: number, message: string): void {
  for (const each of Array.from({ length: count }, (_, index) => index + 1)) {
    commit(repository, `${message} ${each}`);
  }
}

// How many commits a pull request's branch has, how many its base has had since the branch left it, and
// whether the branch has had those merged into it, and how many more of its own since.
interface Going {
  own: number;
  moved: number;
  isUpdated: boolean;
  more: number;
}

// Has `work`, checked out, go so off `main`, which `origin/main` is where it left, and gives the commits
// both are at.
function start(repository: string, { own, moved, isUpdated, more }: Going): PullCommits {
  startOn(repository, "main");
  commit(repository, "Start");
  runGit(repository, ["remote", "add", "origin", "https://github.com/ada/app"]);
  remoteBranch(repository, "origin/main", "main");
  branchAt(repository, "work");
  commits(repository, own, "Own");
  runGit(repository, ["checkout", "--quiet", "main"]);
  commits(repository, moved, "Moved");
  runGit(repository, ["checkout", "--quiet", "work"]);
  runGit(repository, ["merge", "--quiet", "--no-ff", "--no-edit", isUpdated ? "main" : "HEAD"]);
  commits(repository, more, "More");

  return { head: hashOf(repository, "work"), base: hashOf(repository, "main") };
}

const updated: Going = { own: 2, moved: 3, isUpdated: true, more: 1 };

test("while a pull request's base was last fetched before GitHub has it, its branch is compared as it is once that's fetched, by the same name, though it has some of what's new there", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        own: fc.integer({ min: 0, max: 2 }),
        moved: fc.integer({ min: 0, max: 3 }),
        isUpdated: fc.boolean(),
        more: fc.integer({ min: 0, max: 2 }),
      }),
      async (going) => {
        await inRepository(async (repository) => {
          const pullCommits = start(repository, going);
          const now = await compare(repository, { pullRequest, pullCommits });

          remoteBranch(repository, "origin/main", "main");

          const fetched = await compare(repository, { pullRequest });

          expect({ ...now, version: fetched.version }).toStrictEqual(fetched);
          expect(now.base).toMatchObject({ name: "origin/main", commit: pullCommits.base });
        });
      },
    ),
    { numRuns: 12, examples: [[updated]] },
  );
}, 15_000);

// Has `origin/main` be another commit than it's on, off the revision.
function fetchAnother(repository: string, revision: string): void {
  const made = ["commit-tree", "main^{tree}", "-p", revision, "-m", "Another"];

  remoteBranch(repository, "origin/main", runGit(repository, made).trim());
}

test.each([
  ["once that's been fetched since it was read there", "main", {}],
  ["where that's been rewritten there", "main~3", {}],
  ["where the commit GitHub has it at isn't here", "main~3", { base: "1".repeat(40) }],
])("a pull request's branch is compared with its base as fetched %s", async (_, revision, at) => {
  await inRepository(async (repository) => {
    const pullCommits = { ...start(repository, updated), ...at };

    fetchAnother(repository, revision);

    const now = await compare(repository, { pullRequest, pullCommits });

    expect(now).toStrictEqual(await compare(repository, { pullRequest }));
    expect(now.base?.commit).toBe(hashOf(repository, "origin/main"));
  });
});

test("what's picked in place of a pull request's branch, or of its base, or kept as that, is compared as it's fetched, though that's behind GitHub", async () => {
  await inRepository(async (repository) => {
    const given = { pullRequest, pullCommits: start(repository, updated) };
    const other = { head: "refs/heads/other" };
    const swapped = { base: "worktree", head: "default" };
    const asFetched = { base: { commit: hashOf(repository, "origin/main") }, ahead: 7 };

    runGit(repository, ["branch", "other"]);
    remoteBranch(repository, "origin/next", "origin/main");

    await expect(compare(repository, { ...other, ...given })).resolves.toStrictEqual(
      await compare(repository, { ...other, pullRequest }),
    );
    await expect(compare(repository, { ...swapped, ...given })).resolves.toStrictEqual(
      await compare(repository, { ...swapped, pullRequest }),
    );
    await expect(
      compare(repository, { base: "refs/remotes/origin/main", ...given }),
    ).resolves.toMatchObject(asFetched);
    await expect(
      compare(repository, {
        bases: { "refs/heads/work": "refs/remotes/origin/next" },
        ...given,
      }),
    ).resolves.toMatchObject(asFetched);
  });
});
