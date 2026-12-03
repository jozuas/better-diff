import { expect, test } from "vitest";

import { branchAt, commit, hashOf, remoteBranch, startOn } from "../test/commits";
import { commitsNow, compare, shortOf } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";

test("compares the branch checked out with its base, from where it left it", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const shared = commit(repository, "Shared");
    const base = commit(repository, "On base");

    branchAt(repository, "fix-login", shared);
    commit(repository, "One");

    const head = commit(repository, "Two");

    await expect(compare(repository)).resolves.toStrictEqual({
      worktree: { name: "fix-login", ref: "refs/heads/fix-login", commit: head },
      head: null,
      base: { name: "main", ref: "refs/heads/main", commit: base },
      basePicked: false,
      defaultBase: { name: "main", ref: "refs/heads/main", commit: base },
      mergeBase: shared,
      ahead: 2,
      behind: 1,
      version: await commitsNow(repository),
    });
  });
});

test("has nothing to compare while HEAD has no commit", async () => {
  await inRepository(async (repository) => {
    runGit(repository, ["checkout", "--quiet", "--orphan", "new-branch"]);

    await expect(compare(repository)).resolves.toStrictEqual({
      worktree: { name: "new-branch", ref: "refs/heads/new-branch", commit: null },
      head: null,
      base: null,
      basePicked: false,
      defaultBase: null,
      mergeBase: null,
      ahead: 0,
      behind: 0,
      version: await commitsNow(repository),
    });
  });
});

test("compares an orphan branch with a base it has no commit to leave", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository, "Base");

    runGit(repository, ["checkout", "--quiet", "--orphan", "orphan"]);

    await expect(compare(repository)).resolves.toMatchObject({
      worktree: { name: "orphan", commit: null },
      base: { name: "main", commit: base },
      mergeBase: null,
      ahead: 0,
      behind: 0,
    });
  });
});

test("names a detached HEAD by its commit's short hash", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository, "Base");
    const head = commit(repository, "Head");

    runGit(repository, ["update-ref", "refs/heads/main", base]);
    runGit(repository, ["checkout", "--quiet", "--detach", head]);

    await expect(compare(repository)).resolves.toMatchObject({
      worktree: { name: shortOf(repository, head), ref: null, commit: head },
      base: { name: "main" },
      mergeBase: base,
      ahead: 1,
      behind: 0,
      version: await commitsNow(repository),
    });
  });
});

test("says two without common history have none", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository, "Base one");
    commit(repository, "Base two");
    runGit(repository, ["checkout", "--quiet", "--orphan", "unrelated"]);
    commit(repository, "Unrelated");

    await expect(compare(repository)).resolves.toMatchObject({
      base: { name: "main" },
      mergeBase: null,
      ahead: 1,
      behind: 2,
    });
  });
});

test("compares with the base and the head picked, a branch or a commit", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const shared = commit(repository, "Shared");

    remoteBranch(repository, "origin/feature", commit(repository, "Feature"));
    runGit(repository, ["reset", "--quiet", "--hard", shared]);
    branchAt(repository, "work");

    const work = commit(repository, "Work");
    const feature = hashOf(repository, "refs/remotes/origin/feature");

    await expect(
      compare(repository, { base: "refs/remotes/origin/feature", head: shared }),
    ).resolves.toStrictEqual({
      worktree: { name: "work", ref: "refs/heads/work", commit: work },
      head: { name: shortOf(repository, shared), ref: null, commit: shared },
      base: { name: "origin/feature", ref: "refs/remotes/origin/feature", commit: feature },
      basePicked: true,
      defaultBase: { name: "main", ref: "refs/heads/main", commit: shared },
      mergeBase: shared,
      ahead: 0,
      behind: 1,
      version: await commitsNow(repository),
    });
    await expect(
      compare(repository, { base: work, head: "refs/remotes/origin/feature" }),
    ).resolves.toMatchObject({
      head: { name: "origin/feature", ref: "refs/remotes/origin/feature", commit: feature },
      base: { name: shortOf(repository, work), ref: null, commit: work },
      basePicked: true,
      mergeBase: shared,
      ahead: 1,
      behind: 1,
    });
  });
});

test.each(["refs/heads/gone", "refs/tags/v1", "0".repeat(40)])(
  "forgets %s, picked as the base and the head, which the repository hasn't",
  async (picked) => {
    await inRepository(async (repository) => {
      startOn(repository, "main");
      runGit(repository, ["tag", "v1", commit(repository, "Base")]);
      branchAt(repository, "work");

      await expect(compare(repository, { base: picked, head: picked })).resolves.toMatchObject({
        head: null,
        base: { ref: "refs/heads/main" },
        basePicked: false,
      });
    });
  },
);

test("takes the branch checked out, picked as the head, for the worktree", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository, "Base");

    branchAt(repository, "work");

    await expect(compare(repository, { head: "refs/heads/work" })).resolves.toMatchObject({
      head: null,
    });
    await expect(compare(repository, { head: "refs/heads/main" })).resolves.toMatchObject({
      head: { ref: "refs/heads/main" },
    });

    // A commit picked while HEAD names one is still a head of its own.
    runGit(repository, ["checkout", "--quiet", "--detach"]);

    await expect(compare(repository, { head: base })).resolves.toMatchObject({
      worktree: { ref: null },
      head: { ref: null, commit: base },
    });
  });
});
