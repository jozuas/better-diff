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

const merged: PullRequest = { ...pullRequest, state: "merged" };

function commits(repository: string, count: number, message: string): void {
  for (const each of Array.from({ length: count }, (_, index) => index + 1)) {
    commit(repository, `${message} ${each}`);
  }
}

// How a pull request goes: how many commits its branch has, and its base has had since the branch left
// it, whether its branch has that merged into it before it's merged itself, with a merge commit, or as
// it is where it can be, and how many commits its base has had since.
interface Going {
  own: number;
  moved: number;
  isUpdated: boolean;
  how: "--no-ff" | "--ff";
  since: number;
}

const usual: Going = { own: 2, moved: 1, isUpdated: false, how: "--no-ff", since: 1 };

// Has `work` go into `main` so, and checks it out, and gives the commits both were at as it was
// merged, `origin/main`'s being the one it's at since.
function merge(repository: string, going: Partial<Going> = {}): PullCommits {
  const { own, moved, isUpdated, how, since } = { ...usual, ...going };

  startOn(repository, "main");
  commit(repository, "Start");
  runGit(repository, ["remote", "add", "origin", "https://github.com/ada/app"]);
  branchAt(repository, "work");
  commits(repository, own, "Own");
  runGit(repository, ["checkout", "--quiet", "main"]);
  commits(repository, moved, "Moved");

  if (isUpdated) {
    runGit(repository, ["checkout", "--quiet", "work"]);
    runGit(repository, ["merge", "--quiet", "--no-ff", "--no-edit", "main"]);
    runGit(repository, ["checkout", "--quiet", "main"]);
  }

  const at = { head: hashOf(repository, "work"), base: hashOf(repository, "main") };

  runGit(repository, ["merge", "--quiet", how, "--no-edit", "work"]);
  commits(repository, since, "Since");
  remoteBranch(repository, "origin/main", "main");
  runGit(repository, ["checkout", "--quiet", "work"]);

  return at;
}

// Has `origin/main` have what `work` changed as one commit, off where that was before.
function squash(repository: string): void {
  const squashed = ["commit-tree", "work^{tree}", "-p", "origin/main~2", "-m", "All"];

  remoteBranch(repository, "origin/main", runGit(repository, squashed).trim());
}

// Has `work` have all that `origin/main` does, and a commit of its own since.
function update(repository: string): void {
  runGit(repository, ["merge", "--quiet", "--no-edit", "origin/main"]);
  commit(repository, "Next");
}

test("once a pull request's merged, and that's fetched, its branch is compared as before, with its base where that was then, whatever that's had since, and whatever the branch has", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        own: fc.integer({ min: 1, max: 3 }),
        moved: fc.integer({ min: 0, max: 2 }),
        isUpdated: fc.boolean(),
        how: fc.constantFrom("--no-ff" as const, "--ff" as const),
        since: fc.integer({ min: 0, max: 2 }),
      }),
      fc.integer({ min: 0, max: 2 }),
      async (going, more) => {
        await inRepository(async (repository) => {
          const pullCommits = merge(repository, going);

          commits(repository, more, "More");

          const now = await compare(repository, { pullRequest: merged, pullCommits });

          remoteBranch(repository, "origin/main", pullCommits.base);

          const before = await compare(repository, { pullRequest: merged });

          expect({ ...now, version: before.version }).toStrictEqual(before);
          expect(now.base).toMatchObject({ ref: "refs/remotes/origin/main" });
          expect(now.ahead).toBeGreaterThanOrEqual(going.own + more);
        });
      },
    ),
    { numRuns: 8 },
  );
}, 15_000);

test("so is the branch of one that's been merged since it was last read, as open, and one whose base is kept as the branch's", async () => {
  await inRepository(async (repository) => {
    const pullCommits = merge(repository);
    const now = await compare(repository, { pullRequest: merged, pullCommits });
    const bases = { "refs/heads/work": "refs/remotes/origin/main" };

    expect(now).toMatchObject({ ahead: 2, behind: 1, mergeBase: hashOf(repository, "work~2") });
    await expect(compare(repository, { pullRequest, pullCommits })).resolves.toStrictEqual({
      ...now,
      pullRequest,
    });
    await expect(
      compare(repository, { pullRequest: merged, pullCommits, bases }),
    ).resolves.toStrictEqual({ ...now, defaultFrom: "kept" });
  });
});

test.each([
  ["while its base has none of its commits, as once they're squashed", squash, {}],
  ["once its branch has what its base has had since", update, {}],
  ["where the base it was merged into isn't known here", () => {}, { base: "1".repeat(40) }],
  ["where its own commit there isn't known here", () => {}, { head: "1".repeat(40) }],
])(
  "a merged pull request's branch is compared with its base as fetched %s",
  async (_, then, at) => {
    await inRepository(async (repository) => {
      const pullCommits = { ...merge(repository), ...at };

      then(repository);

      const now = await compare(repository, { pullRequest: merged, pullCommits });

      expect(now).toStrictEqual(await compare(repository, { pullRequest: merged }));
      expect(now.base?.commit).toBe(hashOf(repository, "origin/main"));
    });
  },
);

test("what's picked in place of a merged pull request's branch, or of its base, is compared as it is", async () => {
  await inRepository(async (repository) => {
    const pullCommits = merge(repository);
    const other = { head: "refs/heads/other" };
    const base = { base: "refs/remotes/origin/main" };
    const swapped = { base: "worktree", head: "default" };

    runGit(repository, ["branch", "other", "origin/main"]);

    const given = { pullRequest: merged, pullCommits };

    await expect(compare(repository, { ...other, ...given })).resolves.toStrictEqual(
      await compare(repository, { ...other, pullRequest: merged }),
    );
    await expect(compare(repository, { ...base, ...given })).resolves.toMatchObject({ ahead: 0 });
    await expect(compare(repository, { ...swapped, ...given })).resolves.toStrictEqual(
      await compare(repository, { ...swapped, pullRequest: merged }),
    );
  });
});

test("the base of a pull request that's closed without being merged is the default one, as that of an open one is", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository, "Start");
    runGit(repository, ["remote", "add", "origin", "https://github.com/ada/app"]);
    remoteBranch(repository, "origin/main", "main");
    remoteBranch(repository, "origin/next", "main");
    branchAt(repository, "work");
    commits(repository, 2, "Own");

    const open: PullRequest = { ...pullRequest, base: "next" };
    const closed: PullRequest = { ...open, state: "closed" };
    const now = await compare(repository, { pullRequest: closed });

    expect(now).toMatchObject({
      defaultBase: { ref: "refs/remotes/origin/next" },
      defaultFrom: "pullRequest",
      ahead: 2,
    });
    expect({ ...now, pullRequest: open }).toStrictEqual(
      await compare(repository, { pullRequest: open }),
    );
  });
});
