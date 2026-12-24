import * as fc from "fast-check";
import { expect, test } from "vitest";

import { rangeRpc } from "../shared/comparison";
import { commit } from "../test/commits";
import {
  askedExamples,
  askedRange,
  fileOf,
  hashAt,
  listedOf,
  makeHistory,
  rangeIn,
} from "../test/histories";
import type { Range } from "../test/histories";
import { inRepository, runGit, timeout } from "../test/repository";
import { readRange } from "./commit-ranges";

async function read(input: Parameters<typeof readRange>[0]): ReturnType<typeof readRange> {
  const found = await readRange(rangeRpc.input.parse(input));

  return rangeRpc.output.parse(found);
}

function linesOf(repository: string, args: readonly string[]): string[] {
  return runGit(repository, args).split("\n").slice(0, -1);
}

// The hashes of the range's ends, of the older's first parent and of its commits, and the files that
// differ between that parent and the newer end.
interface Found {
  older: string;
  newer: string;
  parent: string | undefined;
  commits: string[];
  changed: string[];
}

// What was read of a range, if one was, with the files git says its diff changes.
function foundOf(
  repository: string,
  { range }: Awaited<ReturnType<typeof readRange>>,
): Found | undefined {
  if (range === null) {
    return undefined;
  }

  const { older, newer, parent, commits } = range;
  const from = parent?.hash ?? runGit(repository, ["mktree"]).trim();

  return {
    older: older.hash,
    newer: newer.hash,
    parent: parent?.hash,
    commits: commits.map(({ hash }) => hash).toSorted(),
    changed: linesOf(repository, ["diff", "--name-only", from, newer.hash]),
  };
}

// What's to be read of the range, if there's one, of the commits with the hashes by their places:
// each changes the one file it adds.
function expectedOf(hashes: readonly string[], range: Range | undefined): Found | undefined {
  if (range === undefined) {
    return undefined;
  }

  const { older, newer, parent, commits } = range;

  return {
    older: hashAt(hashes, older),
    newer: hashAt(hashes, newer),
    parent: parent === null ? undefined : hashAt(hashes, parent),
    commits: commits.map((place) => hashAt(hashes, place)).toSorted(),
    changed: commits.map(fileOf).toSorted(),
  };
}

test(
  "reads a range whose diff changes the files its commits do, and no others, or none",
  async () => {
    await fc.assert(
      fc.asyncProperty(askedRange, async ({ history, group, ends: [one, other] }) => {
        await inRepository(async (repository) => {
          const hashes = makeHistory(repository, history);

          const found = await read({
            directory: repository,
            ends: [hashAt(hashes, one), hashAt(hashes, other)],
            ...listedOf(hashes, group),
          });

          expect(foundOf(repository, found)).toStrictEqual(
            expectedOf(hashes, rangeIn(history, [one, other], group)),
          );
        });
      }),
      {
        numRuns: 60,
        examples: askedExamples,
      },
    );
  },
  timeout,
);

// A commit's names, once git abbreviates its hash to 9 characters.
function named(hash: string) {
  return { hash, short: hash.slice(0, 9) };
}

test("names a range's ends, its first parent and its commits, the newest first, by the short hashes git gives them", async () => {
  await inRepository(async (repository) => {
    runGit(repository, ["config", "core.abbrev", "9"]);

    const root = commit(repository, "Root", { committed: 1000 });
    const first = commit(repository, "First\n\nand its body", { committed: 1001 });
    const second = commit(repository, "Second", { committed: 1002 });

    await expect(
      read({ directory: repository, ends: [second, first], to: second, not: root }),
    ).resolves.toStrictEqual({
      range: {
        older: named(first),
        newer: named(second),
        parent: named(root),
        commits: [
          { ...named(second), subject: "Second" },
          { ...named(first), subject: "First" },
        ],
      },
    });
    await expect(
      read({ directory: repository, ends: [root, first], to: second, not: null }),
    ).resolves.toMatchObject({ range: { parent: null } });
  });
});

test("reads no range one of whose ends the repository hasn't", async () => {
  await inRepository(async (repository) => {
    const head = commit(repository);
    const gone = "1".repeat(40);

    await expect(
      read({ directory: repository, ends: [gone, head], to: head, not: null }),
    ).resolves.toStrictEqual({ range: null });
    await expect(
      read({ directory: repository, ends: [head, gone], to: head, not: null }),
    ).resolves.toStrictEqual({ range: null });
  });
});
