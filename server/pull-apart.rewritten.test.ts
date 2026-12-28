import { rmSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullApart } from "../shared/pull-apart";
import { branchAt, hashOf } from "../test/commits";
import { commitFiles, pushedByAnother, pushWork, rewrite } from "../test/origin";
import { inRepository, runGit, timeout } from "../test/repository";
import { readApart } from "./pull-apart";

// How far HEAD and the pull request's branch are apart, with that read to be at the revision.
async function apartFrom(repository: string, head: string): Promise<PullApart | null> {
  const { apart } = await readApart({
    directory: repository,
    head: hashOf(repository, head),
    base: hashOf(repository, "main"),
  });

  return apart;
}

const few = fc.integer({ min: 0, max: 2 });
const some = fc.integer({ min: 1, max: 2 });

test(
  "commits rewritten here since they were pushed say so, rather than that the ones before that aren't here, until they're pushed by force, though the pull request was read before that",
  async () => {
    await fc.assert(
      fc.asyncProperty(few, some, some, few, async (kept, old, rewritten, onBase) => {
        await inRepository(async (repository) => {
          pushWork(repository, kept, old);

          const ahead = rewrite(repository, rewritten, onBase);

          await expect(apartFrom(repository, "old")).resolves.toStrictEqual({
            behind: 0,
            ahead,
            rewritten: "here",
          });

          runGit(repository, ["push", "--quiet", "--force-with-lease"]);

          await expect(apartFrom(repository, "old")).resolves.toStrictEqual({
            behind: 0,
            ahead: 0,
          });
          await expect(apartFrom(repository, "work")).resolves.toStrictEqual({
            behind: 0,
            ahead: 0,
          });
        });
      }),
      { numRuns: 12 },
    );
  },
  timeout,
);

test(
  "commits only taken off here are ones on GitHub that aren't here, rather than rewritten, and so they are once the branch is started anew from its base",
  async () => {
    await fc.assert(
      fc.asyncProperty(few, some, few, async (kept, old, onBase) => {
        await inRepository(async (repository) => {
          pushWork(repository, kept, old);

          runGit(repository, ["reset", "--quiet", "--hard", "kept"]);

          await expect(apartFrom(repository, "old")).resolves.toStrictEqual({
            behind: old,
            ahead: 0,
          });

          runGit(repository, ["checkout", "--quiet", "main"]);
          commitFiles(repository, "base", onBase);
          runGit(repository, ["checkout", "--quiet", "work"]);
          runGit(repository, ["reset", "--quiet", "--hard", "main"]);

          await expect(apartFrom(repository, "old")).resolves.toStrictEqual({
            behind: kept + old,
            ahead: 0,
          });
        });
      }),
      { numRuns: 12 },
    );
  },
  timeout,
);

// Where a branch that's pushed is put, here or by someone else on GitHub: at commits it has been at.
const revisions = ["kept", "old", "main", "HEAD", "work@{1}"];

const step = fc.oneof(
  fc
    .constantFrom(
      ["commit", "--quiet", "--allow-empty", "--message", "Go on"],
      ["commit", "--quiet", "--allow-empty", "--amend", "--message", "Say it better"],
      ["push", "--quiet", "--force"],
      ["fetch", "--quiet"],
      ...revisions.map((revision) => ["reset", "--quiet", "--hard", revision]),
    )
    .map((args) => (repository: string) => void runGit(repository, args)),
  fc.constantFrom(...revisions).map((revision) => (repository: string) => {
    pushedByAnother(repository, "work", revision);
  }),
);

// Whether pushing by force is what's said to do, where all it would do is take commits off GitHub.
async function losesOnly(repository: string): Promise<boolean> {
  const there = hashOf(join(repository, ".git", "origin.git"), "work");
  const apart = await apartFrom(repository, there);
  const news = runGit(repository, ["rev-list", "HEAD", `^${there}`, "^main"]);

  return apart?.rewritten === "here" && news === "";
}

test(
  "whenever commits are said to be rewritten here, which is to be pushed by force, there's one here that GitHub hasn't",
  async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 5 }), async (steps) => {
        await inRepository(async (repository) => {
          pushWork(repository, 1, 2);

          for (const take of steps) {
            take(repository);
          }

          await expect(losesOnly(repository)).resolves.toBe(false);
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);

test(
  "commits rewritten on GitHub say so, and are none that aren't pushed, before they're fetched and after, until git pull --rebase takes the branch over, with one's own on top",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({ kept: few, old: some, rewritten: some, onBase: few, own: few }),
        // Whether it's fetched before it's read, or not.
        fc.constantFrom(["fetch", "--quiet"], ["status"]),
        async ({ kept, old, rewritten, onBase, own }, meanwhile) => {
          await inRepository(async (repository) => {
            pushWork(repository, kept, old);
            branchAt(repository, "theirs", "kept");

            const behind = rewrite(repository, rewritten, onBase);

            runGit(repository, ["checkout", "--quiet", "work"]);
            pushedByAnother(repository, "work", "theirs");
            commitFiles(repository, "own", own);
            runGit(repository, meanwhile);

            await expect(apartFrom(repository, "theirs")).resolves.toStrictEqual({
              behind,
              ahead: own,
              rewritten: "onGitHub",
            });

            runGit(repository, ["pull", "--quiet", "--rebase"]);

            expect(hashOf(repository, `work~${own}`)).toBe(hashOf(repository, "theirs"));
            await expect(apartFrom(repository, "theirs")).resolves.toStrictEqual({
              behind: 0,
              ahead: own,
            });
          });
        },
      ),
      { numRuns: 12 },
    );
  },
  timeout,
);

test("commits taken off the branch on GitHub are rewritten there once that's fetched, as until then they may have been pushed since the pull request was read", async () => {
  await inRepository(async (repository) => {
    pushWork(repository, 1, 2);
    pushedByAnother(repository, "work", "kept");

    await expect(apartFrom(repository, "kept")).resolves.toStrictEqual({ behind: 0, ahead: 0 });

    runGit(repository, ["fetch", "--quiet"]);

    await expect(apartFrom(repository, "kept")).resolves.toStrictEqual({
      behind: 0,
      ahead: 0,
      rewritten: "onGitHub",
    });
  });
});

test("a branch put back where it was before it was pushed by force is one rewritten on GitHub, which overwrites nothing there", async () => {
  await inRepository(async (repository) => {
    pushWork(repository, 1, 1);
    rewrite(repository, 1, 0);
    runGit(repository, ["push", "--quiet", "--force"]);
    runGit(repository, ["branch", "pushed"]);
    runGit(repository, ["reset", "--quiet", "--hard", "old"]);

    await expect(apartFrom(repository, "pushed")).resolves.toStrictEqual({
      behind: 1,
      ahead: 0,
      rewritten: "onGitHub",
    });
  });
});

test("commits aren't said to be rewritten where nothing tells: without reflogs, or once someone else has pushed on top of the ones before", async () => {
  await inRepository(async (repository) => {
    pushWork(repository, 1, 1);
    runGit(repository, ["branch", "theirs"]);
    rewrite(repository, 1, 0);
    runGit(repository, ["checkout", "--quiet", "theirs"]);
    commitFiles(repository, "theirs", 1);
    runGit(repository, ["checkout", "--quiet", "work"]);
    pushedByAnother(repository, "work", "theirs");

    await expect(apartFrom(repository, "theirs")).resolves.toStrictEqual({ behind: 2, ahead: 1 });

    rmSync(join(repository, ".git", "logs"), { recursive: true });

    await expect(apartFrom(repository, "old")).resolves.toStrictEqual({ behind: 1, ahead: 1 });
  });
});

test("a branch that only tracks the remote's default branch, which it came off, isn't pushed there, so that what it's rebased onto isn't rewritten", async () => {
  await inRepository(async (repository) => {
    pushWork(repository, 0, 1);

    const base = hashOf(repository, "main");

    commitFiles(repository, "work", 1);
    runGit(repository, ["checkout", "--quiet", "main"]);
    commitFiles(repository, "base", 1);
    runGit(repository, ["push", "--quiet", "origin", "main"]);
    runGit(repository, ["remote", "set-head", "origin", "main"]);
    runGit(repository, ["checkout", "--quiet", "work"]);
    runGit(repository, ["branch", "--quiet", "--set-upstream-to=origin/main"]);
    runGit(repository, ["rebase", "--quiet", "origin/main"]);

    const head = hashOf(repository, "old");

    await expect(readApart({ directory: repository, head, base })).resolves.toStrictEqual({
      apart: { behind: 0, ahead: 3, rewritten: "here" },
      at: {
        branch: "refs/heads/work",
        here: hashOf(repository, "work"),
        pushed: null,
        isOrigins: false,
      },
    });
  });
});
