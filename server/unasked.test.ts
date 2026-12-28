import { expect, test } from "vitest";

import { startOn } from "../test/commits";
import { withGitHub } from "../test/github";
import { reading } from "../test/pull-request-read";
import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import { withVariable } from "../test/variables";
import { unaskedOf } from "./unasked";

// Has the test's repository be on `fix-login`, which has been pushed to the URL, whose default branch is
// `main`.
async function pushedTo(url: string, check: (repository: string) => Promise<void>): Promise<void> {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    writeFile(repository, "a.txt", "a\n");
    commitAll(repository);
    runGit(repository, ["remote", "add", "origin", url]);
    runGit(repository, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
    runGit(repository, ["update-ref", "refs/remotes/origin/fix-login", "HEAD"]);
    runGit(repository, ["update-ref", "refs/remotes/origin/not-this/one", "HEAD"]);
    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
    await check(repository);
  });
}

test.each([
  ["git@github.com:ada/app.git", "github.com"],
  ["https://github.example.com/ada/app", "github.example.com"],
  ["https://acme.ghe.com/ada/app.git", "acme.ghe.com"],
  ["https://github.localhost/ada/app.git", "github.localhost"],
])("a branch pushed to %s needs gh to be there, and signed in to %s", async (url, host) => {
  await withGitHub(async (github) => {
    await pushedTo(url, async (repository) => {
      await expect(unaskedOf(repository, "fix-login")).resolves.toStrictEqual({
        kind: "signedOut",
        host,
      });
    });

    expect(github.asked()).toStrictEqual([]);
  }, {});
});

test("a branch pushed to GitHub needs gh where there's none", async () => {
  await pushedTo("git@github.com:ada/app.git", async (repository) => {
    const git = runGit(repository, ["--exec-path"]).trim();

    await withVariable("PATH", git, async () => {
      await expect(unaskedOf(repository, "fix-login")).resolves.toStrictEqual({
        kind: "missing",
        host: "github.com",
      });
    });
  });
});

test.each([
  ["that's of another host", "git@gitlab.com:ada/app.git", "fix-login"],
  ["whose URL is by a name of ssh's", "git@github.com-work:ada/app.git", "fix-login"],
  ["that has a name like it", "https://notgithub.com/ada/app.git", "fix-login"],
  ["that hasn't the branch", "git@github.com:ada/app.git", "not-pushed"],
  ["that has only branches under its name", "git@github.com:ada/app.git", "not-this"],
  ["whose default branch it is", "git@github.com:ada/app.git", "main"],
])(
  "nothing's needed to see the pull request of a branch with a remote %s",
  async (_, url, branch) => {
    await withGitHub(async () => {
      await pushedTo(url, async (repository) => {
        await expect(unaskedOf(repository, branch)).resolves.toBeUndefined();
      });
    }, {});
  },
);

test("what's needed is said of the branch while Paseo isn't signed in and knows no pull request of it, and not once it's asked, or while one of it is known", async () => {
  const gitRuntime = { currentBranch: "fix-login" };
  const signedOut = { featuresEnabled: false, pullRequest: null };

  const pullRequest = {
    number: 12,
    url: "https://github.com/ada/app/pull/12",
    state: "open",
    baseRefName: "main",
    repoOwner: "ada",
    repoName: "app",
  };

  await withGitHub(async () => {
    await pushedTo("git@github.com:ada/app.git", async (repository) => {
      const at = { workspaceDirectory: repository, gitRuntime };
      const { read } = reading();
      const unasked = { kind: "signedOut", host: "github.com" };

      await expect(read({ ...at, githubRuntime: signedOut })).resolves.toMatchObject({ unasked });
      await expect(
        read({ ...at, githubRuntime: { featuresEnabled: true, pullRequest: null } }),
      ).resolves.not.toHaveProperty("unasked");
      await read({ ...at, githubRuntime: { pullRequest } });
      await expect(read({ ...at, githubRuntime: signedOut })).resolves.not.toHaveProperty(
        "unasked",
      );
    });
  }, {});
});

test("nothing's needed once gh is signed in to the host", async () => {
  await withGitHub(
    async () => {
      await pushedTo("git@github.com:ada/app.git", async (repository) => {
        await expect(unaskedOf(repository, "fix-login")).resolves.toBeUndefined();
      });
    },
    { "github.com": "ada" },
  );
});
