import { expect, test } from "vitest";

import type { PullRequest } from "../shared/pull-request";
import { baseCandidates, compare, withCandidates } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";

// The branches its pull request can be into, the likeliest first.
const intoNext = ["refs/remotes/upstream/next", "refs/remotes/origin/next", "refs/heads/next"];

// The pull request of the branch checked out, `work`, into `next` of the repository `upstream` is
// at, but for what's given.
function pullRequestOf(given: Partial<PullRequest> = {}): PullRequest {
  return { number: 12, branch: "work", base: "next", repository: "Ada/App", ...given };
}

// Sets up a repository with each branch a default base can be, those its pull request can be into
// among them, but for those gone, a fork of the one `upstream` is at.
function withRemotes(repository: string, gone: readonly string[] = []): void {
  runGit(repository, ["remote", "add", "origin", "git@github.com:grace/app.git"]);
  runGit(repository, ["remote", "add", "upstream", "https://github.com/ada/app"]);
  withCandidates(repository, [...intoNext.filter((ref) => !gone.includes(ref)), ...baseCandidates]);
}

test.each(["next", "main", "master", "trunk", "kept-by-paseo"])(
  "compares with %s, the base of the branch's pull request, as with the same branch picked, whatever else but the base kept could be the default base",
  async (base) => {
    await inRepository(async (repository) => {
      withRemotes(repository);

      const pullRequest = pullRequestOf({ base, repository: "Grace/App" });
      const picked = await compare(repository, { base: `refs/remotes/origin/${base}` });

      await expect(compare(repository, { pullRequest })).resolves.toStrictEqual({
        ...picked,
        picked: { base: "default", head: "worktree" },
        defaultBase: picked.base,
        defaultFrom: "pullRequest",
        pullRequest: 12,
      });
    });
  },
);

test.each([
  ["of the remote it's on, where the repository has it", [], intoNext[0]],
  ["of origin, where that remote's isn't there", intoNext.slice(0, 1), intoNext[1]],
  ["here, where no remote's is", intoNext.slice(0, 2), intoNext[2]],
])("the base of a pull request is the branch %s", async (_, gone, ref) => {
  await inRepository(async (repository) => {
    withRemotes(repository, gone);

    await expect(compare(repository, { pullRequest: pullRequestOf() })).resolves.toMatchObject({
      defaultBase: { ref },
      defaultFrom: "pullRequest",
    });
  });
});

test("a pull request whose base the repository hasn't leaves the default base as it is without one", async () => {
  await inRepository(async (repository) => {
    withRemotes(repository, intoNext);

    await expect(compare(repository, { pullRequest: pullRequestOf() })).resolves.toStrictEqual({
      ...(await compare(repository)),
      pullRequest: 12,
    });
  });
});

test("the base kept for the branch is the default one in place of its pull request's", async () => {
  await inRepository(async (repository) => {
    withRemotes(repository);

    const bases = { "refs/heads/work": "refs/heads/master" };

    await expect(
      compare(repository, { bases, pullRequest: pullRequestOf() }),
    ).resolves.toStrictEqual({ ...(await compare(repository, { bases })), pullRequest: 12 });
  });
});

test.each([
  ["another branch", ["main"]],
  ["no branch", ["--detach"]],
])("a pull request says nothing of the default base while %s is checked out", async (_, on) => {
  await inRepository(async (repository) => {
    withRemotes(repository);
    runGit(repository, ["checkout", "--quiet", ...on]);

    await expect(compare(repository, { pullRequest: pullRequestOf() })).resolves.toStrictEqual(
      await compare(repository),
    );
  });
});
