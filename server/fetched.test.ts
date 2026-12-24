import { rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { remoteBranch } from "../test/commits";
import { lastFetched, remoteIn, withRemotes, writtenAt } from "../test/fetches";
import { runGit, writeFile } from "../test/repository";

const main = "refs/remotes/origin/main";

test("a branch nothing says was fetched has no time, nor has one of no remote the repository has", async () => {
  await withRemotes(["origin"], async (repository) => {
    remoteBranch(repository, "gone/main", main);

    await expect(lastFetched(repository, main)).resolves.toBeNull();
    await expect(lastFetched(repository, "refs/remotes/gone/main")).resolves.toBeNull();
    await expect(lastFetched(repository, "refs/heads/main")).resolves.toBeNull();
  });
});

test("a fetch that finds nothing new says when it was, to the second, by the FETCH_HEAD it writes", async () => {
  await withRemotes(["origin"], async (repository) => {
    runGit(repository, ["fetch", "--quiet"]);
    writtenAt(repository, 1_700_000_000.9);

    await expect(lastFetched(repository, main)).resolves.toStrictEqual({
      remote: "origin",
      at: 1_700_000_000,
    });
  });
});

test("a fetch of another branch, or from another remote, says nothing of the branch, though it's by the same name there", async () => {
  await withRemotes(["origin", "fork"], async (repository) => {
    runGit(repository, ["fetch", "--quiet", "origin", "side"]);

    await expect(lastFetched(repository, main)).resolves.toBeNull();

    runGit(repository, ["fetch", "--quiet", "fork"]);

    await expect(lastFetched(repository, main)).resolves.toBeNull();
    await expect(lastFetched(repository, "refs/remotes/fork/main")).resolves.toMatchObject({
      remote: "fork",
    });

    runGit(repository, ["fetch", "--quiet", "origin"]);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ remote: "origin" });
  });
});

test("a fetch that fails says nothing", async () => {
  await withRemotes(["origin"], async (repository, remotes) => {
    rmSync(remoteIn(remotes, "origin"), { recursive: true });

    expect(() => runGit(repository, ["fetch", "--quiet", "origin"])).toThrow("Command failed");
    await expect(lastFetched(repository, main)).resolves.toBeNull();
  });
});

test("a fetch in any of the repository's worktrees says when it was, and the last of them does", async () => {
  await withRemotes(["origin"], async (repository) => {
    const other = join(repository, "other");

    runGit(repository, ["worktree", "add", "--quiet", "--detach", other, main]);
    runGit(other, ["fetch", "--quiet"]);
    writtenAt(other, 1_700_000_000);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ at: 1_700_000_000 });

    runGit(repository, ["fetch", "--quiet"]);
    writtenAt(repository, 1_600_000_000);

    await expect(lastFetched(other, main)).resolves.toMatchObject({ at: 1_700_000_000 });

    writtenAt(repository, 1_800_000_000);

    await expect(lastFetched(other, main)).resolves.toMatchObject({ at: 1_800_000_000 });
  });
});

// Has git reach a host over ssh by running what it would run there on this computer.
function reachHere(repository: string): void {
  writeFile(repository, ".git/ssh.sh", 'for last; do :; done\neval "$last"\n');
  runGit(repository, ["config", "core.sshCommand", `sh '${join(repository, ".git", "ssh.sh")}'`]);
  runGit(repository, ["config", "ssh.variant", "ssh"]);
}

test.each([
  ["a path", (path: string) => path],
  ["a path without its .git", (path: string) => path.replace(/\.git$/u, "")],
  ["a path that ends in slashes", (path: string) => `${path}//`],
  [
    "a path without a .git that ends in a slash",
    (path: string) => path.replace("up.git", "plain/"),
  ],
  ["a host and a path", (path: string) => `host:${path}`],
  ["a user, a host and a path", (path: string) => `ada@host:${path}`],
  ["a URL", (path: string) => `ssh://host${path}`],
  ["a URL with a user and a password", (path: string) => `ssh://ada:secret@host${path}/`],
  ["a URL with an @ in its path", (path: string) => `ssh://host${path.replace("up", "/up@home")}`],
  ["a URL the config writes another for", (path: string) => `up:${path}`],
])("a fetch says when it was whatever git calls the remote it's from by: %s", async (_, urlOf) => {
  await withRemotes(["up@home", "up"], async (repository, remotes) => {
    reachHere(repository);
    symlinkSync(remoteIn(remotes, "up"), join(remotes, "plain"));
    runGit(repository, ["config", "url.ssh://ada@host/.insteadOf", "up:/"]);
    runGit(repository, ["remote", "set-url", "up", urlOf(remoteIn(remotes, "up"))]);
    runGit(repository, ["fetch", "--quiet", "up"]);
    writtenAt(repository, 1_700_000_000);

    await expect(lastFetched(repository, "refs/remotes/up/main")).resolves.toStrictEqual({
      remote: "up",
      at: 1_700_000_000,
    });
  });
});

test("a branch is of the remote with the longest name it can be of, and a partial clone's as any is", async () => {
  await withRemotes(["fork"], async (repository, remotes) => {
    for (const name of ["a", "a/b", "a/b/c"]) {
      runGit(repository, ["config", `remote.${name}.url`, remoteIn(remotes, "fork")]);
    }

    runGit(repository, ["config", "remote.a/b.promisor", "true"]);
    runGit(repository, ["config", "remote.a/b.partialCloneFilter", "blob:none"]);
    remoteBranch(repository, "a/b/main", "refs/remotes/fork/main");
    runGit(repository, ["fetch", "--quiet", "fork"]);

    await expect(lastFetched(repository, "refs/remotes/a/b/main")).resolves.toMatchObject({
      remote: "a/b",
    });
  });
});
