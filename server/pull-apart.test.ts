import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullApartRpc } from "../shared/pull-apart";
import { branchAt, commit, hashOf, startOn } from "../test/commits";
import { inRepository, runGit, timeout } from "../test/repository";
import { readApart } from "./pull-apart";

const gone = "1".repeat(40);

// How far HEAD and the pull request's branch are apart, as the RPC's schemas take and give it.
async function apartOf(
  directory: string,
  head: string,
  base = "main",
): Promise<RpcOutput<typeof pullApartRpc>["apart"]> {
  const input = { directory, head: hashOf(directory, head), base: hashOf(directory, base) };
  const read = await readApart(pullApartRpc.input.parse(input));

  return pullApartRpc.output.parse(read).apart;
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

          await expect(apartOf(repository, "pull")).resolves.toStrictEqual({
            behind: there + merges,
            ahead: here,
          });
        });
      }),
      { numRuns: 20 },
    );
  },
  timeout,
);

test("how far they're apart isn't known while the pull request's commit isn't here, or HEAD has none", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const base = commit(repository);
    const head = commit(repository, "Pull request");
    const directory = repository;

    await expect(readApart({ directory, head: gone, base })).resolves.toStrictEqual({
      apart: null,
    });
    startOn(repository, "empty");
    await expect(readApart({ directory, head, base })).resolves.toStrictEqual({ apart: null });
  });
});

test("commits of the base's count too while it isn't here", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository);

    const head = commit(repository, "Pull request");

    runGit(repository, ["checkout", "--quiet", "--orphan", "other"]);
    commit(repository, "Here");

    await expect(readApart({ directory: repository, head, base: gone })).resolves.toStrictEqual({
      apart: { behind: 2, ahead: 1 },
    });
  });
});
