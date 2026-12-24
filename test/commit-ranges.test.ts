import * as fc from "fast-check";
import { expect, test } from "vitest";

import { rangeTo, selectedRows } from "../client/commit-range";
import { readRange } from "../server/commit-ranges";
import { listCommits } from "../server/commits";
import { commitsRpc } from "../shared/comparison";
import { askedExamples, askedRange, hashAt, listedOf, makeHistory } from "./histories";
import type { Asked } from "./histories";
import { inRepository, timeout } from "./repository";

// The hashes of the commits Better Diff's server reads of the range between the two commits, and of
// the rows highlighted once one's row is Shift-clicked with the other selected, of as many rows as
// the group lists, in order: none of either where there's no range.
async function rangesOf(repository: string, { history, group, ends }: Asked, limit: number) {
  const hashes = makeHistory(repository, history);
  const listed = { directory: repository, ...listedOf(hashes, group) };
  const [anchor, reached] = [hashAt(hashes, ends[0]), hashAt(hashes, ends[1])];
  const { range } = await readRange({ ...listed, ends: [anchor, reached] });

  const { commits } = commitsRpc.output.parse(
    await listCommits({ ...listed, pushed: null, limit }),
  );

  const rows = { section: { group: "commits" }, commits } as const;

  const selected = rangeTo(
    { group: "commits", hash: anchor },
    { group: "commits", hash: reached },
    [rows],
  );

  return {
    read: range?.commits.map(({ hash }) => hash).toSorted(),
    highlighted: "hash" in selected ? undefined : [...selectedRows(selected, rows)].toSorted(),
  };
}

// Whether a range is selected that the server reads none of.
function onlySelected({ read, highlighted }: Awaited<ReturnType<typeof rangesOf>>): boolean {
  return highlighted !== undefined && read === undefined;
}

const twoCommits = askedRange.filter(({ ends: [one, other] }) => one !== other);

test(
  "shift-clicking selects a range wherever the server reads one, and nowhere else, and highlights the rows of its commits",
  async () => {
    await fc.assert(
      fc.asyncProperty(twoCommits, async (asked) => {
        await inRepository(async (repository) => {
          const { read, highlighted } = await rangesOf(repository, asked, 100);

          expect(highlighted).toStrictEqual(read);
        });
      }),
      { numRuns: 60, examples: askedExamples },
    );
  },
  timeout,
);

test(
  "shift-clicking selects no range the server reads none of, though the group lists only some of its commits",
  async () => {
    await fc.assert(
      fc.asyncProperty(twoCommits, fc.integer({ min: 2, max: 6 }), async (asked, limit) => {
        await inRepository(async (repository) => {
          expect(onlySelected(await rangesOf(repository, asked, limit))).toBe(false);
        });
      }),
      { numRuns: 60 },
    );
  },
  timeout,
);
