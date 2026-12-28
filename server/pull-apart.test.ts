import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullApartRpc } from "../shared/pull-apart";
import { branchAt, commit, hashOf, remoteBranch, startOn } from "../test/commits";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { readApart } from "./pull-apart";

const gone = "1".repeat(40);

// How far HEAD and the pull request's branch are apart, and the commits here that's by, as the RPC's
// schemas take and give it.
async function readOf(
  directory: string,
  head: string,
  base = "main",
): Promise<RpcOutput<typeof pullApartRpc>> {
  const input = { directory, head: hashOf(directory, head), base: hashOf(directory, base) };
  const read = await readApart(pullApartRpc.input.parse(input));

  return pullApartRpc.output.parse(read);
}

// Has the branch checked out be pushed to the remote's with its name, which is at the revision.
function pushedAt(repository: string, branch: string, revision: string): void {
  remoteBranch(repository, `origin/${branch}`, revision);
  runGit(repository, ["config", "remote.origin.url", "https://github.com/octo/sample.git"]);
  runGit(repository, ["config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"]);
  runGit(repository, ["config", "push.default", "current"]);
}

function commitsOn(repository: string, branch: string, from: string, count: number): void {
  branchAt(repository, branch, from);

  for (let at = 0; at < count; at += 1) {
    commit(repository, `${branch} ${at}`);
  }
}

const few = fc.integer({ min: 0, max: 3 });

test(
  "the pull request's branch and HEAD are apart by the commits either has that the other hasn't, but not by its base's, though one of them has it merged",
  async () => {
    await fc.assert(
      fc.asyncProperty(few, few, few, few, async (shared, there, onBase, here) => {
        await inRepository(async (repository) => {
          startOn(repository, "main");
          commit(repository, "main");
          commitsOn(repository, "pull", "main", shared);
          commitsOn(repository, "here", "pull", here);
          commitsOn(repository, "pull", "pull", there);
          commitsOn(repository, "main", "main", onBase);
          // As someone brings the branch up to date with its base on GitHub.
          runGit(repository, ["checkout", "--quiet", "pull"]);
          runGit(repository, ["merge", "--quiet", "--no-ff", "--no-edit", "main"]);
          runGit(repository, ["checkout", "--quiet", "here"]);

          const merges = Number(
            runGit(repository, ["rev-list", "--count", "--merges", "pull"]).trim(),
          );

          await expect(readOf(repository, "pull")).resolves.toStrictEqual({
            apart: { behind: there + merges, ahead: here },
            at: {
              branch: "refs/heads/here",
              here: hashOf(repository, "here"),
              pushed: null,
              isOrigins: false,
            },
          });
        });
      }),
      { numRuns: 20 },
    );
  },
  timeout,
);

test(
  "the pull request's branch is where the remote's branch HEAD's is pushed to is, though it was read before that was pushed or fetched",
  async () => {
    await fc.assert(
      fc.asyncProperty(few, few, few, few, async (read, since, unpulled, unpublished) => {
        await inRepository(async (repository) => {
          startOn(repository, "main");
          commit(repository, "main");
          commitsOn(repository, "pull", "main", read);
          commitsOn(repository, "pushed", "pull", since + unpulled);
          pushedAt(repository, "here", "pushed");
          commitsOn(repository, "here", `pushed~${unpulled}`, unpublished);

          await expect(readOf(repository, "pull")).resolves.toStrictEqual({
            apart: { behind: unpulled, ahead: unpublished },
            at: {
              branch: "refs/heads/here",
              here: hashOf(repository, "here"),
              pushed: hashOf(repository, "refs/remotes/origin/here"),
              isOrigins: true,
            },
          });
        });
      }),
      { numRuns: 15 },
    );
  },
  timeout,
);

test("the remote's branch doesn't count where the repository hasn't its commit, or HEAD names no branch", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository);
    commitsOn(repository, "here", "main", 1);
    pushedAt(repository, "here", "here");

    const here = hashOf(repository, "here");

    writeFile(repository, ".git/refs/remotes/origin/here", `${gone}\n`);

    await expect(readOf(repository, "main")).resolves.toStrictEqual({
      apart: { behind: 0, ahead: 1 },
      at: { branch: "refs/heads/here", here, pushed: null, isOrigins: false },
    });

    remoteBranch(repository, "origin/here", here);
    runGit(repository, ["checkout", "--quiet", "--detach"]);

    await expect(readOf(repository, "main")).resolves.toStrictEqual({
      apart: { behind: 0, ahead: 1 },
      at: { branch: null, here, pushed: null, isOrigins: false },
    });
  });
});

test("the remote's branch is told apart where it's another remote's than origin, as a fork's, which Paseo doesn't fetch by itself", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository);
    commitsOn(repository, "here", "main", 1);
    pushedAt(repository, "here", "here");
    remoteBranch(repository, "origin-2/here", "main");
    runGit(repository, ["config", "remote.origin-2.url", "https://github.com/ada/sample.git"]);
    runGit(repository, [
      "config",
      "remote.origin-2.fetch",
      "+refs/heads/*:refs/remotes/origin-2/*",
    ]);
    runGit(repository, ["config", "branch.here.pushRemote", "origin-2"]);

    await expect(readOf(repository, "here")).resolves.toMatchObject({
      at: { pushed: hashOf(repository, "main"), isOrigins: false },
    });
  });
});

test("how far they're apart isn't known while the pull request's commit isn't here, or HEAD has none, but the commits here are", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository);
    const head = commit(repository, "Pull request");
    const directory = repository;

    pushedAt(repository, "main", base);

    await expect(readApart({ directory, head: gone, base })).resolves.toStrictEqual({
      apart: null,
      at: { branch: "refs/heads/main", here: head, pushed: base, isOrigins: true },
    });
    startOn(repository, "empty");
    await expect(readApart({ directory, head, base })).resolves.toStrictEqual({
      apart: null,
      at: { branch: "refs/heads/empty", here: null, pushed: null, isOrigins: false },
    });
  });
});

test("commits of the base's count too while it isn't here", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository);

    const head = commit(repository, "Pull request");

    runGit(repository, ["checkout", "--quiet", "--orphan", "other"]);

    const here = commit(repository, "Here");

    await expect(readApart({ directory: repository, head, base: gone })).resolves.toStrictEqual({
      apart: { behind: 2, ahead: 1 },
      at: { branch: "refs/heads/other", here, pushed: null, isOrigins: false },
    });
  });
});

test("how far they're apart is of a branch that's being rebased, though HEAD names none then", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository);
    const head = commit(repository, "Pull request");

    startOn(repository, "work");
    runGit(repository, ["reset", "--quiet", "--soft", base]);
    commit(repository, "Work");
    expect(() => runGit(repository, ["rebase", "--quiet", "--exec", "false", "main"])).toThrow(
      "git rebase --continue",
    );
    expect(runGit(repository, ["branch", "--show-current"])).toBe("");

    await expect(readApart({ directory: repository, head, base })).resolves.toMatchObject({
      at: { branch: "refs/heads/work" },
    });
  });
});
