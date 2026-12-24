import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitsRpc } from "../shared/comparison";
import { commit, hashOf } from "../test/commits";
import { inRepository, runGit, timeout } from "../test/repository";
import { listCommits } from "./commits";

async function list(
  input: Omit<Parameters<typeof listCommits>[0], "pushed">,
): ReturnType<typeof listCommits> {
  const listed = await listCommits(commitsRpc.input.parse({ ...input, pushed: null }));

  return commitsRpc.output.parse(listed);
}

// What `git rev-list` lists, the newest first.
function revList(repository: string, args: readonly string[]): string[] {
  return runGit(repository, ["rev-list", ...args])
    .split("\n")
    .slice(0, -1);
}

// Commits as many times, each a second after the one before, so git lists them in order.
function commitTimes(repository: string, count: number): void {
  for (const index of Array.from({ length: count }, (_, at) => at)) {
    commit(repository, `Commit ${index}`, { committed: 1000 + index });
  }
}

test(
  "lists the commits after those it's told to leave out, as git log lists them, and says whether there are more after them",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 6 }),
        fc.nat({ max: 7 }),
        fc.integer({ min: 1, max: 4 }),
        async (count, skip, limit) => {
          await inRepository(async (repository) => {
            commitTimes(repository, count);

            const to = hashOf(repository, "HEAD");
            const page = await list({ directory: repository, to, not: null, skip, limit });

            expect(page.commits.map(({ hash }) => hash)).toStrictEqual(
              revList(repository, [`--skip=${skip}`, `--max-count=${limit}`, to]),
            );
            expect(page.more).toBe(count > skip + limit);
          });
        },
      ),
      {
        numRuns: 30,
        examples: [
          [3, 0, 3],
          [3, 1, 2],
          [3, 1, 1],
          [2, 5, 1],
        ],
      },
    );
  },
  timeout,
);

test("pages read one after another list every commit once, in turn, as one read of them all does, and only the last has no more", async () => {
  await inRepository(async (repository) => {
    commitTimes(repository, 5);

    const range = { directory: repository, to: hashOf(repository, "HEAD"), not: null };
    const all = await list({ ...range, limit: 5 });

    const pages = await Promise.all([
      list({ ...range, limit: 2 }),
      list({ ...range, skip: 2, limit: 2 }),
      list({ ...range, skip: 4, limit: 2 }),
    ]);

    expect(pages.flatMap(({ commits }) => commits)).toStrictEqual(all.commits);
    expect(pages.map(({ more }) => more)).toStrictEqual([true, true, false]);
  });
});
