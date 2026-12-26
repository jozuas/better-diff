import { expect, test } from "vitest";

import { pullRequestRpc } from "../shared/pull-request";
import { inRepository, runGit } from "../test/repository";
import { pullRequestBases, readPullRequest } from "./pull-requests";

type Host = Parameters<typeof readPullRequest>[1]["paseo"];

type WorkspaceRead = Awaited<ReturnType<ReturnType<Host["workspaces"]["ref"]>["refresh"]>>;

// What's read of the workspace `w`, as the RPC's schema gives it, where Paseo has read this of it,
// and nothing of any other.
async function readOf(workspace: WorkspaceRead) {
  const read = await readPullRequest(pullRequestRpc.input.parse({ workspace: "w" }), {
    paseo: {
      workspaces: {
        ref: (asked) => ({
          refresh: async () => {
            await Promise.resolve();

            return asked === "w" ? workspace : null;
          },
        }),
      },
    },
  });

  return pullRequestRpc.output.parse(read);
}

const gitRuntime = { currentBranch: "fix-login" };

const open = {
  number: 12,
  state: "open",
  baseRefName: "next",
  repoOwner: "Ada",
  repoName: "App",
};

test.each(["open", "merged"])("reads the branch's pull request while it's %s", async (state) => {
  const workspace = { gitRuntime, githubRuntime: { pullRequest: { ...open, state } } };

  await expect(readOf(workspace)).resolves.toStrictEqual({
    read: true,
    pullRequest: { number: 12, branch: "fix-login", base: "next", repository: "Ada/App" },
  });
});

test.each([
  ["the branch has none", { gitRuntime, githubRuntime: { pullRequest: null } }],
  ["Paseo is signed in to no host", { gitRuntime, githubRuntime: {} }],
  [
    "it was closed without being merged",
    { gitRuntime, githubRuntime: { pullRequest: { ...open, state: "closed" } } },
  ],
  [
    "HEAD is detached",
    { gitRuntime: { currentBranch: null }, githubRuntime: { pullRequest: open } },
  ],
  [
    "Paseo doesn't say which number it has",
    { gitRuntime, githubRuntime: { pullRequest: { ...open, number: undefined } } },
  ],
  [
    "Paseo doesn't say whose repository it's in",
    { gitRuntime, githubRuntime: { pullRequest: { ...open, repoOwner: undefined } } },
  ],
  [
    "Paseo doesn't say which repository it's in",
    { gitRuntime, githubRuntime: { pullRequest: { ...open, repoName: undefined } } },
  ],
])("reads that there's no pull request where %s", async (_, workspace) => {
  await expect(readOf(workspace)).resolves.toStrictEqual({ read: true, pullRequest: null });
});

test.each([
  ["neither the worktree's git state nor its pull request", {}],
  ["no pull request, but the worktree's git state", { gitRuntime }],
  ["neither, and says so", { gitRuntime: null, githubRuntime: null }],
  ["no git state, but that there's no pull request", { githubRuntime: { pullRequest: null } }],
  ["no workspace of that name", null],
])("says it isn't read yet while Paseo has read %s", async (_, workspace) => {
  await expect(readOf(workspace)).resolves.toStrictEqual({ read: false, pullRequest: null });
});

test("the base of a pull request is known to be a branch of the remotes whose URLs name its repository, in either case, and not to be origin's by that name, or the local one", async () => {
  await inRepository(async (repository) => {
    const next = { number: 12, branch: "fix-login", base: "next", repository: "Ada/App" };

    const namesakes = [
      ["namesake", "refs/remotes/origin/next"],
      ["namesake", "refs/heads/next"],
    ];

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual(namesakes);

    for (const [remote, url] of [
      ["origin", "https://github.com/grace/app.git"],
      ["fork.of.ada", "git@github.com:ada/app.git"],
      ["other", "https://github.com/ada/app-2"],
      ["mirror", "/srv/git/ada/app.git"],
      ["upstream", "https://github.com/ADA/App"],
    ] as const) {
      runGit(repository, ["remote", "add", remote, url]);
    }

    runGit(repository, ["config", "remote.other.pushurl", "https://github.com/ada/app"]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/fork.of.ada/next"],
      ["pullRequest", "refs/remotes/upstream/next"],
      ...namesakes,
    ]);
  });
});
