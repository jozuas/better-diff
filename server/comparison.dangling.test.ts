import { expect, test } from "vitest";

import { branchesRpc } from "../shared/comparison";
import { commit, danglingBranch, remoteBranch, startOn } from "../test/commits";
import { commitsNow, compare, keepPaseoBase } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";
import { listChanges } from "./changes";
import { listBranches } from "./comparison";
import { readVersion } from "./versions";

test("lists a branch that names a commit the repository hasn't by name, last, without a commit, and the others as they are", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const main = commit(repository, "Main", { committed: 2000 });

    danglingBranch(repository, "refs/heads/a-gone");
    danglingBranch(repository, "refs/remotes/origin/gone");

    const listed = await listBranches(branchesRpc.input.parse({ directory: repository }));

    expect(branchesRpc.output.parse(listed).branches).toStrictEqual([
      expect.objectContaining({ ref: "refs/heads/main", commit: main, subject: "Main" }),
      {
        ref: "refs/heads/a-gone",
        name: "a-gone",
        commit: null,
        subject: "",
        committed: null,
        worktree: null,
      },
      {
        ref: "refs/remotes/origin/gone",
        name: "origin/gone",
        commit: null,
        subject: "",
        committed: null,
        worktree: null,
      },
    ]);
  });
});

test("lists a branch committed to as 1970 started, the earliest git has a commit be, before one without a commit", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository, "Old", { committed: 0 });
    danglingBranch(repository, "refs/heads/a-gone");

    const { branches } = await listBranches({ directory: repository });

    expect(branches.map(({ ref, committed }) => [ref, committed])).toStrictEqual([
      ["refs/heads/main", 0],
      ["refs/heads/a-gone", null],
    ]);
  });
});

test("compares as without it a branch that names a commit the repository hasn't: picked, it's forgotten, and the default base is the next the repository has", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");

    const work = commit(repository, "Work");

    remoteBranch(repository, "origin/master", work);
    danglingBranch(repository, "refs/remotes/origin/main");
    danglingBranch(repository, "refs/heads/gone");
    keepPaseoBase(repository, "refs/heads/gone");

    const bases = { "refs/heads/work": "refs/heads/gone" };
    const master = { name: "origin/master", ref: "refs/remotes/origin/master", commit: work };

    await expect(
      compare(repository, { base: "refs/heads/gone", head: "refs/remotes/origin/main", bases }),
    ).resolves.toStrictEqual({
      worktree: { name: "work", ref: "refs/heads/work", commit: work },
      head: null,
      base: master,
      picked: { base: "default", head: "worktree" },
      defaultBase: master,
      defaultFrom: "usual",
      pullRequest: null,
      pushed: null,
      mergeBase: work,
      ahead: 0,
      behind: 0,
      version: await commitsNow(repository),
    });
  });
});

test("has no default base where the remote's HEAD names a branch without the commit it names", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");
    commit(repository, "Work");
    danglingBranch(repository, "refs/remotes/origin/trunk");
    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);

    await expect(compare(repository)).resolves.toMatchObject({ base: null, defaultBase: null });
  });
});

test("reads the versions, and changes that of the commits, as a branch comes to name a commit the repository hasn't", async () => {
  await inRepository(async (repository) => {
    commit(repository, "First");

    const before = await readVersion({ directory: repository });

    danglingBranch(repository, "refs/remotes/origin/gone");

    const { version, commits } = await readVersion({ directory: repository });

    expect(commits).not.toBe(before.commits);
    expect(version).toBe(before.version);
    await expect(listChanges({ directory: repository })).resolves.toMatchObject({ version });
  });
});
