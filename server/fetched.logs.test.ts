import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { hashOf } from "../test/commits";
import {
  forget,
  gitAt,
  lastFetched,
  moveIn,
  remoteIn,
  withRemotes,
  writtenAt,
} from "../test/fetches";
import { runGit } from "../test/repository";

const main = "refs/remotes/origin/main";

test.each([
  ["fetch"],
  ["fetch origin"],
  ["fetch --all"],
  ["fetch --quiet --prune origin"],
  ["fetch origin --prune --quiet"],
  ["remote update"],
  ["pull --quiet"],
  ["pull --quiet --rebase origin"],
])(
  "git %s says when it was of the remote's other branches too, by the one it moves",
  async (command) => {
    await withRemotes(["origin"], async (repository, remotes) => {
      runGit(repository, ["config", "branch.work.remote", "origin"]);
      runGit(repository, ["config", "branch.work.merge", "refs/heads/main"]);
      moveIn(remoteIn(remotes, "origin"), "side");
      gitAt(repository, 1_700_000_000, command.split(" "));
      forget(repository);

      await expect(lastFetched(repository, main)).resolves.toStrictEqual({
        remote: "origin",
        at: 1_700_000_000,
      });
    });
  },
);

test.each([
  ["fetch origin side"],
  ["fetch origin +refs/heads/side:refs/remotes/origin/side --force"],
  ["pull --quiet origin side"],
])("git %s, which names a branch, says when it was of that one alone", async (command) => {
  await withRemotes(["origin"], async (repository, remotes) => {
    moveIn(remoteIn(remotes, "origin"), "side");
    gitAt(repository, 1_700_000_000, command.split(" "));
    forget(repository);

    await expect(lastFetched(repository, "refs/remotes/origin/side")).resolves.toStrictEqual({
      remote: "origin",
      at: 1_700_000_000,
    });
    await expect(lastFetched(repository, main)).resolves.toBeNull();
  });
});

test("a clone says when it was, and a push that moves the branch says nothing, whether it's before a fetch or after", async () => {
  await withRemotes(["origin"], async (repository, remotes) => {
    const clone = join(repository, "clone");

    gitAt(repository, 1_600_000_000, ["clone", "--quiet", remoteIn(remotes, "origin"), clone]);

    await expect(lastFetched(clone, main)).resolves.toMatchObject({ at: 1_600_000_000 });

    runGit(repository, ["checkout", "--quiet", "--detach", main]);
    runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Work"]);
    gitAt(repository, 1_700_000_000, ["push", "--quiet", "origin", "HEAD:refs/heads/main"]);

    expect(hashOf(repository, main)).toBe(hashOf(repository, "HEAD"));
    await expect(lastFetched(repository, main)).resolves.toBeNull();

    moveIn(remoteIn(remotes, "origin"), "main");
    gitAt(repository, 1_710_000_000, ["fetch", "--quiet", "origin"]);
    forget(repository);
    runGit(repository, ["checkout", "--quiet", "--detach", main]);
    runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "More work"]);
    gitAt(repository, 1_720_000_000, ["push", "--quiet", "origin", "HEAD:refs/heads/main"]);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ at: 1_710_000_000 });
  });
});

test("the last of what a FETCH_HEAD and the reflogs say is when it was", async () => {
  await withRemotes(["origin"], async (repository, remotes) => {
    moveIn(remoteIn(remotes, "origin"), "main");
    gitAt(repository, 1_700_000_000, ["fetch", "--quiet", "origin"]);
    writtenAt(repository, 1_600_000_000);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ at: 1_700_000_000 });

    writtenAt(repository, 1_800_000_000);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ at: 1_800_000_000 });
  });
});

test("a background fetch of Paseo's, a dry run after which it moves the branches that changed itself, says when it was only once it moves one", async () => {
  await withRemotes(["origin"], async (repository, remotes) => {
    const dryRun = ["fetch", "--dry-run", "--porcelain", "--prune", "origin"];

    gitAt(repository, 1_700_000_000, dryRun);

    await expect(lastFetched(repository, main)).resolves.toBeNull();

    moveIn(remoteIn(remotes, "origin"), "side");
    gitAt(repository, 1_700_000_000, dryRun);

    expect(existsSync(join(repository, ".git", "FETCH_HEAD"))).toBe(false);
    await expect(lastFetched(repository, main)).resolves.toBeNull();

    gitAt(repository, 1_700_000_000, [
      "update-ref",
      "-m",
      "fetch origin --prune (paseo background fetch)",
      "refs/remotes/origin/side",
      hashOf(remoteIn(remotes, "origin"), "side"),
    ]);

    await expect(lastFetched(repository, main)).resolves.toMatchObject({ at: 1_700_000_000 });
  });
});
