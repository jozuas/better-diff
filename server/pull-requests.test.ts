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
  url: "https://GitHub.com/Ada/App/pull/12",
  state: "open",
  baseRefName: "next",
  repoOwner: "Ada",
  repoName: "App",
};

test.each(["open", "merged"])("reads the branch's pull request while it's %s", async (state) => {
  const workspace = { gitRuntime, githubRuntime: { pullRequest: { ...open, state } } };

  await expect(readOf(workspace)).resolves.toStrictEqual({
    read: true,
    pullRequest: {
      number: 12,
      branch: "fix-login",
      base: "next",
      repository: "Ada/App",
      host: "github.com",
      isGitHub: true,
    },
  });
});

test.each([
  ["GitHub's", { forge: "github" }, true],
  ["GitLab's", { forge: "gitlab" }, false],
  ["Gitea's", { forge: "gitea" }, false],
  ["GitHub's, as Paseo that says nothing of it reads no other", {}, true],
])("says whether the pull request is GitHub's where it's %s", async (_, given, isGitHub) => {
  const workspace = { ...given, gitRuntime, githubRuntime: { pullRequest: open } };

  await expect(readOf(workspace)).resolves.toMatchObject({ pullRequest: { number: 12, isGitHub } });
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
  [
    "Paseo doesn't say which host it's on",
    { gitRuntime, githubRuntime: { pullRequest: { ...open, url: "" } } },
  ],
])("reads that there's no pull request where %s", async (_, workspace) => {
  await expect(readOf(workspace)).resolves.toStrictEqual({ read: true, pullRequest: null });
});

test.each([
  ["neither the worktree's git state nor its pull request", {}],
  ["no pull request, but the worktree's git state", { gitRuntime }],
  ["neither, and says so", { gitRuntime: null, githubRuntime: null }],
  ["no git state, but that there's no pull request", { githubRuntime: { pullRequest: null } }],
  ["no git state, but a pull request", { githubRuntime: { pullRequest: open } }],
  ["no workspace of that name", null],
])("says it isn't read yet while Paseo has read %s", async (_, workspace) => {
  await expect(readOf(workspace)).resolves.toStrictEqual({ read: false, pullRequest: null });
});

const next = {
  number: 12,
  branch: "fix-login",
  base: "next",
  repository: "Ada/App",
  host: "github.com",
  isGitHub: true,
};

const namesakes = [
  ["namesake", "refs/remotes/origin/next"],
  ["namesake", "refs/heads/next"],
];

function addRemotes(repository: string, remotes: readonly (readonly [string, string])[]): void {
  for (const [remote, url] of remotes) {
    runGit(repository, ["remote", "add", remote, url]);
  }
}

test("the base of a pull request is known to be a branch of the remotes whose URLs name its repository and its host, in either case, and not to be origin's by that name, or the local one", async () => {
  await inRepository(async (repository) => {
    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual(namesakes);

    addRemotes(repository, [
      ["origin", "https://github.com/grace/app.git"],
      ["fork.of.ada", "git@github.com:ada/app.git"],
      ["other", "https://github.com/ada/app-2"],
      ["directory", "/srv/git/ada/app.git"],
      ["upstream", "https://GitHub.com/ADA/App"],
    ]);
    runGit(repository, ["config", "remote.other.pushurl", "https://github.com/ada/app"]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/fork.of.ada/next"],
      ["pullRequest", "refs/remotes/upstream/next"],
      ...namesakes,
    ]);
  });
});

test("the base of a pull request isn't known to be a branch of a remote whose URL names its repository on another host, which comes after those known to be, and before the others", async () => {
  await inRepository(async (repository) => {
    addRemotes(repository, [
      ["origin", "git@github.com:grace/app.git"],
      ["mirror", "https://gitlab.com/ada/app.git"],
      ["upstream", "https://github.com/ada/app"],
    ]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/upstream/next"],
      ["namesake", "refs/remotes/mirror/next"],
      ...namesakes,
    ]);
  });
});

test("the base of a pull request is known to be a branch of the remotes on its host, though origin's URL names no host", async () => {
  await inRepository(async (repository) => {
    addRemotes(repository, [
      ["origin", "/srv/git/ada/app.git"],
      ["upstream", "https://github.com/ada/app"],
    ]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/upstream/next"],
      ...namesakes,
    ]);
  });
});

test("a pull request's host goes by the name origin's URL has for it too, as one of ssh's, and not by those the other remotes' have", async () => {
  await inRepository(async (repository) => {
    addRemotes(repository, [
      ["work", "git@github-work:ada/app.git"],
      ["home", "git@github-home:ada/app.git"],
      ["origin", "git@github-work:grace/app.git"],
      ["upstream", "https://github.com/ada/app"],
    ]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/work/next"],
      ["pullRequest", "refs/remotes/upstream/next"],
      ["namesake", "refs/remotes/home/next"],
      ...namesakes,
    ]);
  });
});

test("the base of a pull request is known to be a branch of a remote whose URL names its repository once the config has written another for it, or before", async () => {
  await inRepository(async (repository) => {
    addRemotes(repository, [
      ["origin", "https://github.com/grace/app"],
      ["host", "gh:ada/app"],
      ["owner", "ada:app"],
      ["proxied", "https://github.com/ada/app"],
      ["other", "ada:app-2"],
    ]);
    runGit(repository, ["config", "url.git@github.com:.insteadOf", "gh:"]);
    runGit(repository, ["config", "url.https://github.com/ada/.insteadOf", "ada:"]);
    runGit(repository, [
      "config",
      "url.https://proxy.test/hub/ada/.insteadOf",
      "https://github.com/ada/",
    ]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/proxied/next"],
      ["pullRequest", "refs/remotes/host/next"],
      ["pullRequest", "refs/remotes/owner/next"],
      ...namesakes,
    ]);
  });
});

test("the base of a pull request is a branch of a remote once, though it has several URLs", async () => {
  await inRepository(async (repository) => {
    addRemotes(repository, [["upstream", "https://gitlab.com/ada/app"]]);
    runGit(repository, ["remote", "set-url", "--add", "upstream", "https://github.com/ada/app"]);

    await expect(pullRequestBases(repository, next)).resolves.toStrictEqual([
      ["pullRequest", "refs/remotes/upstream/next"],
      ...namesakes,
    ]);
  });
});
