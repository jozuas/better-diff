import { expect, test } from "vitest";

import type { PullRequest } from "../shared/pull-request";
import { baseCandidates, compare, withCandidates } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";

// The branch its pull request is into, and then those that only have its name, the likeliest first.
const intoNext = ["refs/remotes/upstream/next", "refs/remotes/origin/next", "refs/heads/next"];

// The pull request of the branch checked out, `work`, into `next` of the repository `upstream` is
// at, but for what's given.
function pullRequestOf(given: Partial<PullRequest> = {}): PullRequest {
  return {
    number: 12,
    branch: "work",
    base: "next",
    repository: "Ada/App",
    host: "github.com",
    isGitHub: true,
    ...given,
  };
}

// Sets up a repository with each branch a default base can be, those its pull request can be into
// among them, but for those gone, a fork of the one `upstream` is at.
function withRemotes(repository: string, gone: readonly string[] = []): void {
  runGit(repository, ["remote", "add", "origin", "git@github.com:grace/app.git"]);
  runGit(repository, ["remote", "add", "upstream", "https://github.com/ada/app"]);
  withCandidates(repository, [...intoNext.filter((ref) => !gone.includes(ref)), ...baseCandidates]);
}

test.each([
  ["next", true],
  ["next", false],
  ["main", true],
  ["master", true],
  ["trunk", true],
  ["kept-by-paseo", true],
])(
  "compares with %s, the base of the branch's pull request, as with the same branch picked, whatever else but the base kept could be the default base, and whether it's GitHub's (%s) or not",
  async (base, isGitHub) => {
    await inRepository(async (repository) => {
      withRemotes(repository);

      const pullRequest = pullRequestOf({ base, repository: "Grace/App", isGitHub });
      const picked = await compare(repository, { base: `refs/remotes/origin/${base}` });

      await expect(compare(repository, { pullRequest })).resolves.toStrictEqual({
        ...picked,
        picked: { base: "default", head: "worktree" },
        defaultBase: picked.base,
        defaultFrom: "pullRequest",
        pullRequest,
      });
    });
  },
);

test.each([
  ["of the remote it's on, where the repository has it", [], intoNext[0], "pullRequest"],
  [
    "of origin with its name, where that remote's isn't there, though not known to be it",
    intoNext.slice(0, 1),
    intoNext[1],
    "namesake",
  ],
  [
    "here with its name, where no remote's is, though not known to be it",
    intoNext.slice(0, 2),
    intoNext[2],
    "namesake",
  ],
])("the default base is, for that of a pull request, the branch %s", async (_, gone, ref, from) => {
  await inRepository(async (repository) => {
    withRemotes(repository, gone);

    await expect(compare(repository, { pullRequest: pullRequestOf() })).resolves.toMatchObject({
      defaultBase: { ref },
      defaultFrom: from,
    });
  });
});

test("a pull request whose base the repository hasn't leaves the default base as it is without one, and says which that is", async () => {
  await inRepository(async (repository) => {
    withRemotes(repository, intoNext);

    const pullRequest = pullRequestOf();

    await expect(compare(repository, { pullRequest })).resolves.toStrictEqual({
      ...(await compare(repository)),
      pullRequest,
    });
  });
});

test("the base kept for the branch is the default one in place of its pull request's", async () => {
  await inRepository(async (repository) => {
    withRemotes(repository);

    const bases = { "refs/heads/work": "refs/heads/master" };
    const pullRequest = pullRequestOf();

    await expect(compare(repository, { bases, pullRequest })).resolves.toStrictEqual({
      ...(await compare(repository, { bases })),
      pullRequest,
    });
  });
});

test("the default base is that of the branch's pull request though a tag has the branch's name too", async () => {
  await inRepository(async (repository) => {
    withRemotes(repository);
    runGit(repository, ["update-ref", "refs/tags/work", "HEAD"]);

    // As Paseo names the branch.
    const branch = runGit(repository, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();

    expect(branch).not.toBe("work");

    await expect(
      compare(repository, { pullRequest: pullRequestOf({ branch }) }),
    ).resolves.toMatchObject({ defaultBase: { ref: intoNext[0] }, defaultFrom: "pullRequest" });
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
