import { join } from "node:path";

import { expect, test } from "vitest";

import { branchAt, commit, danglingBranch, hashOf, remoteBranch, startOn } from "../test/commits";
import { baseCandidates, commitsNow, compare, withCandidates } from "../test/comparison";
import { inDirectory, inRepository, runGit } from "../test/repository";

// Has the repository's config be what's given.
function configure(repository: string, config: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(config)) {
    runGit(repository, ["config", name, value]);
  }
}

// Starts the repository on `main`, with a remote by each of the names, each in the directory and
// with a `main` of its own, fetched, and checks out a new branch, `work`, with a commit of its own.
function withRemotes(repository: string, directory: string, names: readonly string[]): void {
  startOn(repository, "main");
  commit(repository, "Start");

  for (const name of names) {
    const remote = join(directory, name);

    runGit(repository, ["init", "--quiet", "--bare", remote]);
    runGit(repository, ["remote", "add", name, remote]);
    runGit(repository, ["push", "--quiet", name, "main"]);
  }

  branchAt(repository, "work");
  commit(repository, "Work");
}

// How `git push` can be set up to push `work`, and the remote branch it then pushes it to.
const pushes: [string, Record<string, string>, string][] = [
  [
    "by its name, which its first push has it track",
    { "push.autoSetupRemote": "true" },
    "origin/work",
  ],
  [
    "by its name, though it tracks the branch it came off",
    {
      "push.default": "current",
      "branch.work.remote": "origin",
      "branch.work.merge": "refs/heads/main",
    },
    "origin/work",
  ],
  [
    "to its upstream",
    {
      "push.default": "upstream",
      "branch.work.remote": "origin",
      "branch.work.merge": "refs/heads/topic",
    },
    "origin/topic",
  ],
  [
    "to a fork, while it tracks another's branch",
    {
      "push.default": "current",
      "remote.pushDefault": "fork",
      "branch.work.remote": "origin",
      "branch.work.merge": "refs/heads/topic",
    },
    "fork/work",
  ],
  [
    "by a refspec that names it",
    { "remote.origin.push": "refs/heads/work:refs/heads/topic" },
    "origin/topic",
  ],
  [
    "by a refspec that names HEAD, as Paseo has a fork's pull request's branch",
    {
      "remote.fork.push": "HEAD:refs/heads/topic",
      "branch.work.pushRemote": "fork",
      "branch.work.remote": "fork",
      "branch.work.merge": "refs/heads/topic",
    },
    "fork/topic",
  ],
];

test.each(pushes)(
  "the head is pushed where git push pushes it, once it has: %s",
  async (_, config, name) => {
    await inDirectory(async (directory) => {
      await inRepository(async (repository) => {
        withRemotes(repository, directory, ["origin", "fork"]);
        configure(repository, config);

        await expect(compare(repository)).resolves.toMatchObject({ pushed: null });

        const pushed = hashOf(repository, "HEAD");

        runGit(repository, ["push", "--quiet"]);
        commit(repository, "More work");

        await expect(compare(repository)).resolves.toMatchObject({
          base: { ref: "refs/remotes/origin/main" },
          pushed: { name, ref: `refs/remotes/${name}`, commit: pushed },
        });
      });
    });
  },
);

// Has `work` track the branch, by its full name, on the remote.
function track(repository: string, remote: string, branch: string): void {
  configure(repository, { "branch.work.remote": remote, "branch.work.merge": branch });
}

// Sets up a repository with the branches a default base can be, and the remote ones given.
function withBranches(repository: string, branches: readonly string[]): void {
  withCandidates(repository, baseCandidates);
  runGit(repository, ["remote", "add", "origin", "/nowhere"]);

  for (const branch of branches) {
    remoteBranch(repository, branch);
  }
}

test("the head is pushed nowhere where that's the base, whose commits it's listed without already, and there again once another base is picked", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, ["origin/work"]);
    track(repository, "origin", "refs/heads/work");

    const base = "refs/remotes/origin/work";

    await expect(compare(repository, { base })).resolves.toMatchObject({
      base: { ref: base },
      pushed: null,
    });
    await expect(compare(repository)).resolves.toMatchObject({ pushed: { ref: base } });
  });
});

test("the head is pushed where it is without a base", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");
    commit(repository, "Work");
    runGit(repository, ["remote", "add", "origin", "/nowhere"]);
    remoteBranch(repository, "origin/work");
    track(repository, "origin", "refs/heads/work");

    await expect(compare(repository)).resolves.toMatchObject({
      base: null,
      pushed: { ref: "refs/remotes/origin/work" },
    });
  });
});

test.each([
  ["the base Paseo keeps", "kept-by-paseo", {}],
  ["the remote's default branch", "trunk", {}],
  ["origin/main", "main", {}],
  ["the base kept for it", "kept", { bases: { "refs/heads/work": "refs/remotes/origin/kept" } }],
  [
    "the base of its pull request",
    "next",
    {
      pullRequest: {
        number: 12,
        branch: "work",
        base: "next",
        repository: "ada/app",
        host: "github.com",
        isGitHub: true,
      },
    },
  ],
])(
  "a head that only tracks the branch it came off is pushed nowhere, whichever base is picked: %s",
  async (_, name, given) => {
    await inRepository(async (repository) => {
      withBranches(repository, ["origin/kept", "origin/next", "origin/topic"]);
      track(repository, "origin", `refs/heads/${name}`);

      const base = "refs/remotes/origin/topic";

      await expect(compare(repository, { ...given, base })).resolves.toMatchObject({
        base: { ref: base },
        pushed: null,
      });
    });
  },
);

test("a head that tracks a branch of one remote and is pushed to another, where git can't tell which of its branches, is pushed nowhere", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, ["origin/topic", "paseo-pr-12/topic"]);
    track(repository, "origin", "refs/heads/topic");

    await expect(compare(repository)).resolves.toMatchObject({
      pushed: { ref: "refs/remotes/origin/topic" },
    });

    configure(repository, {
      "remote.paseo-pr-12.url": "/nowhere",
      "remote.paseo-pr-12.push": "HEAD:refs/heads/topic",
      "branch.work.pushRemote": "paseo-pr-12",
    });

    await expect(compare(repository)).resolves.toMatchObject({ pushed: null });
  });
});

test("a head that tracks a local branch is pushed nowhere, though git push would push it there", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, []);
    runGit(repository, ["branch", "topic"]);
    track(repository, ".", "refs/heads/topic");

    await expect(compare(repository)).resolves.toMatchObject({ pushed: null });

    configure(repository, { "push.default": "upstream" });

    await expect(compare(repository)).resolves.toMatchObject({ pushed: null });
  });
});

test("another local branch as the head is pushed where that branch is, and a remote branch, a commit and a detached HEAD, nowhere", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, ["origin/work", "origin/topic"]);
    configure(repository, { "push.default": "current" });
    runGit(repository, ["branch", "topic"]);

    const picked = ["refs/heads/topic", "refs/remotes/origin/topic", hashOf(repository, "HEAD")];

    const pushed = await Promise.all(
      picked.map(async (head) => {
        const compared = await compare(repository, { head });

        return compared.pushed;
      }),
    );

    expect(pushed).toStrictEqual([
      {
        name: "origin/topic",
        ref: "refs/remotes/origin/topic",
        commit: hashOf(repository, "origin/topic"),
      },
      null,
      null,
    ]);

    runGit(repository, ["checkout", "--quiet", "--detach"]);

    await expect(compare(repository)).resolves.toMatchObject({ pushed: null });
  });
});

test("where the head is pushed is named apart from a local branch of its name", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, ["origin/work"]);
    track(repository, "origin", "refs/heads/work");
    runGit(repository, ["branch", "origin/work"]);

    await expect(compare(repository)).resolves.toMatchObject({
      pushed: { name: "remotes/origin/work" },
    });
  });
});

test("the head is pushed nowhere where the branch it's pushed to names a commit the repository hasn't", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, []);
    track(repository, "origin", "refs/heads/work");
    danglingBranch(repository, "refs/remotes/origin/work");

    await expect(compare(repository)).resolves.toMatchObject({ pushed: null });
  });
});

test("the commits' version changes as where the head is pushed does, by the config alone", async () => {
  await inRepository(async (repository) => {
    withBranches(repository, ["origin/work"]);

    const before = await commitsNow(repository);

    track(repository, "origin", "refs/heads/work");

    await expect(commitsNow(repository)).resolves.not.toBe(before);
  });
});
