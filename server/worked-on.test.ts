import { expect, test } from "vitest";

import { branchAt, commit, startOn } from "../test/commits";
import { inRepository, runGit, writeFile } from "../test/repository";
import { listChanges } from "./changes";

async function branchOf(directory: string): Promise<string | null> {
  const { branch } = await listChanges({ directory });

  return branch;
}

// Has `fix/login`, checked out in the repository off its `main`, change what `main` has changed since.
function divergeIn(repository: string): void {
  startOn(repository, "main");
  writeFile(repository, "a.txt", "alpha\n");
  commit(repository, "Start");
  branchAt(repository, "fix/login");
  writeFile(repository, "a.txt", "bravo\n");
  commit(repository, "Fix the login");
  runGit(repository, ["checkout", "--quiet", "main"]);
  writeFile(repository, "a.txt", "charlie\n");
  commit(repository, "Go on");
  runGit(repository, ["checkout", "--quiet", "fix/login"]);
}

test("the worktree's changes are listed with the branch checked out, by its full name, though it has no commit, and with none while HEAD is detached", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "fix/login");
    await expect(branchOf(repository)).resolves.toBe("refs/heads/fix/login");

    writeFile(repository, "a.txt", "alpha\n");
    commit(repository, "Start");
    runGit(repository, ["checkout", "--quiet", "--detach"]);

    await expect(branchOf(repository)).resolves.toBeNull();
  });
});

test.each(["--merge", "--apply"])(
  "a branch being rebased with %s is still the one the worktree's work is on, and there's none while a detached HEAD is",
  async (way) => {
    await inRepository(async (repository) => {
      divergeIn(repository);
      expect(() => runGit(repository, ["rebase", way, "main"])).toThrow("git rebase --continue");
      expect(runGit(repository, ["branch", "--show-current"])).toBe("");

      await expect(branchOf(repository)).resolves.toBe("refs/heads/fix/login");

      runGit(repository, ["rebase", "--abort"]);
      runGit(repository, ["checkout", "--quiet", "--detach"]);
      expect(() => runGit(repository, ["rebase", way, "main"])).toThrow("git rebase --continue");

      await expect(branchOf(repository)).resolves.toBeNull();
    });
  },
);
