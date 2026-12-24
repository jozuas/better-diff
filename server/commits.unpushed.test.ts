import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitsRpc } from "../shared/comparison";
import { inRepository, runGit, timeout } from "../test/repository";
import { listCommits } from "./commits";

// The commits of a history, by how far back in it each one's parents are, the first without any:
// one of them for most, and two for a merge.
const history = fc.array(
  fc.uniqueArray(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 2 }),
  { minLength: 3, maxLength: 8 },
);

// Makes the commits, each a second after the one before, and returns their hashes, the oldest first.
function commitHistory(repository: string, commits: readonly (readonly number[])[]): string[] {
  const tree = runGit(repository, ["write-tree"]).trim();
  const hashes: string[] = [];

  for (const [index, back] of commits.entries()) {
    const parents = back.flatMap((steps) => hashes.at(-steps) ?? []);
    const person = `Test <test@example.com> ${1000 + index} +0000`;

    const object = [
      `tree ${tree}`,
      ...parents.map((parent) => `parent ${parent}`),
      `author ${person}`,
      `committer ${person}`,
      "",
      `Commit ${index}\n`,
    ].join("\n");

    hashes.push(
      runGit(repository, ["hash-object", "-t", "commit", "-w", "--stdin"], object).trim(),
    );
  }

  return hashes;
}

// The hash the number picks, or none without a number.
function pickedOf(hashes: readonly string[], picked: number | null): string | null {
  return picked === null ? null : (hashes[picked % hashes.length] ?? null);
}

// Whether the commit is in the history of the other, or is it.
function isIn(repository: string, commit: string, other: string): boolean {
  return runGit(repository, ["rev-list", other]).includes(commit);
}

test(
  "a commit is unpushed where the remote branch hasn't it in its history, whichever of the two is ahead, and whatever page it's on",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        history,
        fc.record({ not: fc.option(fc.nat()), pushed: fc.nat() }),
        fc.record({ skip: fc.nat({ max: 2 }), limit: fc.integer({ min: 1, max: 6 }) }),
        async (commits, { not, pushed }, page) => {
          await inRepository(async (repository) => {
            const hashes = commitHistory(repository, commits);
            const at = String(pickedOf(hashes, pushed));

            const { commits: listed } = commitsRpc.output.parse(
              await listCommits(
                commitsRpc.input.parse({
                  directory: repository,
                  to: hashes.at(-1),
                  not: pickedOf(hashes, not),
                  pushed: at,
                  ...page,
                }),
              ),
            );

            expect(listed.map(({ unpushed }) => unpushed)).toStrictEqual(
              listed.map(({ hash }) => !isIn(repository, hash, at)),
            );
          });
        },
      ),
      {
        numRuns: 30,
        examples: [
          [[[1], [1], [1], [1]], { not: 0, pushed: 1 }, { skip: 0, limit: 6 }],
          [[[1], [1], [2], [1]], { not: 0, pushed: 1 }, { skip: 0, limit: 6 }],
          [[[1], [1], [1], [1]], { not: null, pushed: 2 }, { skip: 0, limit: 6 }],
        ],
      },
    );
  },
  timeout,
);

test("no commit is unpushed of a head that's pushed nowhere", async () => {
  await inRepository(async (repository) => {
    const hashes = commitHistory(repository, [[1], [1]]);

    const { commits } = await listCommits(
      commitsRpc.input.parse({
        directory: repository,
        to: hashes.at(-1),
        not: null,
        pushed: null,
        limit: 5,
      }),
    );

    expect(commits.map(({ unpushed }) => unpushed)).toStrictEqual([false, false]);
  });
});
