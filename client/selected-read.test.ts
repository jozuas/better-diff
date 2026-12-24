import { expect, test, vi } from "vitest";

import { comparedCommit, comparisonOf, selectedCommit, selectedRange } from "../test/compared";
import type { Narrowing } from "./committed-files";
import type { Comparison } from "./comparison";
import { narrowingRead, selectedQuery, selectionGone } from "./selected-read";
import type { SelectedReads } from "./selected-read";
import type { Narrowed } from "./tab-state";

const head = "aaaa1111";
const base = "bbbb2222";
const commit = selectedCommit({ hash: "a1b2c3d4e5f6", short: "a1b2c3d", parent: "9f8e7d6c5b4a" });
const range = selectedRange();
const atCommit = { group: "commits", hash: commit.hash } as const;
const atRange = { group: "commits", anchor: range.newer.hash, reached: range.older.hash } as const;

const none = { commit: null, range: null };
const oneRead = { commit, range: null };
const rangeRead = { commit: null, range };

const since = {
  reviewed: { tree: "7777aaaa", sent: 1_700_000_000_000 },
  from: "1111eeee",
  now: "8888bbbb",
};

const all: Narrowing = { kind: "all" };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };
const noBase = { base: null, mergeBase: null, ahead: 0, behind: 0 };

test.each([
  ["nothing, with none selected", undefined, { commits: none, since }, all],
  ["all that's new on the base", "newOnBase", { commits: none, since }, { kind: "newOnBase" }],
  [
    "the commit selected, as read",
    atCommit,
    { commits: oneRead, since },
    { kind: "commit", group: "commits", commit },
  ],
  [
    "the commit selected in what's new on the base",
    { group: "newOnBase", hash: commit.hash },
    { commits: oneRead, since: null },
    { kind: "commit", group: "newOnBase", commit },
  ],
  ["nothing, once the commit's group no longer lists it", atCommit, { commits: none, since }, all],
  [
    "the range of commits selected, as read",
    atRange,
    { commits: rangeRead, since },
    { kind: "range", selected: atRange, commits: range },
  ],
  [
    "nothing, once the range's group no longer lists its ends",
    atRange,
    { commits: none, since },
    all,
  ],
  [
    "the changes since the last review, as read",
    "sinceReview",
    { commits: undefined, since },
    { kind: "sinceReview", ...since },
  ],
  [
    "nothing, with no worktree reviewed to read what changed since from",
    "sinceReview",
    { commits: oneRead, since: null },
    all,
  ],
] as const)("the committed files are narrowed to %s", (_, narrowed, selected, narrowing) => {
  expect(narrowingRead(narrowed, selected)).toStrictEqual(narrowing);
});

test.each([
  ["a commit is", atCommit, { commits: undefined, since }],
  ["a range of commits is", atRange, { commits: undefined, since }],
  ["none is", undefined, { commits: undefined, since }],
  ["the changes since the last review are", "sinceReview", { commits: none, since: undefined }],
] as const)(
  "what narrows the committed files is unknown until what's selected is read, where %s",
  (_, narrowed, selected) => {
    expect(narrowingRead(narrowed, selected)).toBeUndefined();
  },
);

// What's read of what's selected by its query, which is read once the comparison is, and each read
// it takes, in turn.
async function readBy(comparison: Comparison | undefined, narrowed: Narrowed | undefined) {
  const readCommit = vi.fn<SelectedReads["commit"]>().mockResolvedValue({ commit });
  const readRange = vi.fn<SelectedReads["range"]>().mockResolvedValue({ range });
  const reads = { commit: readCommit, range: readRange };
  const read = await selectedQuery("/repository", comparison, narrowed, reads).queryFn();

  const asked = [
    ...readCommit.mock.calls.map(([input]) => ({ commit: input })),
    ...readRange.mock.calls.map(([input]) => ({ range: input })),
  ];

  return { read, asked };
}

const listed = { directory: "/repository", to: head, not: base };

test.each([
  [
    "among those the head has that the base hasn't",
    comparisonOf(),
    { group: "commits", hash: "1234" },
    { ...listed, hash: "1234" },
  ],
  [
    "among those new on the base",
    comparisonOf(),
    { group: "newOnBase", hash: "1234" },
    { ...listed, hash: "1234", to: base, not: head },
  ],
  [
    "among the head's newest",
    comparisonOf({ ahead: 0 }),
    { group: "commits", hash: "1234" },
    { ...listed, hash: "1234", not: null },
  ],
  [
    "among those of a commit picked as the head",
    comparisonOf({ head: comparedCommit("5678") }),
    { group: "commits", hash: "1234" },
    { ...listed, hash: "1234", to: "5678" },
  ],
] as const)("the commit selected is read %s", async (_, comparison, narrowed, input) => {
  await expect(readBy(comparison, narrowed)).resolves.toStrictEqual({
    read: oneRead,
    asked: [{ commit: input }],
  });
});

test("the range of commits selected is read by its two ends, among the commits its group lists", async () => {
  const selected = { group: "newOnBase", anchor: "1234", reached: "5678" } as const;

  await expect(readBy(comparisonOf(), selected)).resolves.toStrictEqual({
    read: rangeRead,
    asked: [{ range: { ...listed, ends: ["1234", "5678"], to: base, not: head } }],
  });
});

test.each([
  ["while none is selected", comparisonOf(), undefined],
  ["while all that's new on the base shows", comparisonOf(), "newOnBase"],
  ["while what changed since the last review shows", comparisonOf(), "sinceReview"],
  ["until the comparison is read", undefined, { group: "commits", hash: "1234" }],
  [
    "while its group lists none, without a base",
    comparisonOf(noBase),
    { group: "newOnBase", hash: "1234" },
  ],
  [
    "while the head has no commit",
    comparisonOf({ worktree: unborn }),
    { group: "commits", anchor: "1234", reached: "5678" },
  ],
] as const)("no commit selected is read %s", async (_, comparison, narrowed) => {
  await expect(readBy(comparison, narrowed)).resolves.toStrictEqual({ read: none, asked: [] });
});

function noReads(): never {
  throw new Error("Nothing is read.");
}

function queryOf(comparison: Comparison | undefined, narrowed?: Narrowed) {
  return selectedQuery("/repository", comparison, narrowed, { commit: noReads, range: noReads });
}

test("what's selected is read once the comparison is, as one of the directory's commits, and never for having been read long ago", () => {
  expect(queryOf(undefined, atCommit).enabled).toBe(false);
  expect(queryOf(comparisonOf())).toMatchObject({
    enabled: true,
    staleTime: Infinity,
  });
  expect(queryOf(comparisonOf(), atCommit).queryKey.slice(0, 3)).toStrictEqual([
    "commits",
    "/repository",
    "selected",
  ]);
});

test("what's selected is read again as another commit or range of commits is, or its group lists others", () => {
  const keys = [
    queryOf(comparisonOf(), atCommit),
    queryOf(comparisonOf(), { ...atCommit, hash: "1234" }),
    queryOf(comparisonOf(), atRange),
    queryOf(comparisonOf(), { ...atRange, reached: "1234" }),
    queryOf(comparisonOf({ head: comparedCommit("5678") }), atCommit),
    queryOf(comparisonOf()),
  ].map(({ queryKey }) => JSON.stringify(queryKey));

  expect(new Set(keys).size).toBe(keys.length);
  expect(queryOf(comparisonOf(), { ...atCommit }).queryKey).toStrictEqual(
    queryOf(comparisonOf(), atCommit).queryKey,
  );
});

test.each([
  [true, "a commit its group no longer lists", { commits: none, since }, atCommit],
  [false, "a commit its group lists", { commits: oneRead, since: null }, atCommit],
  [false, "a commit not read yet", { commits: undefined, since: null }, atCommit],
  [
    true,
    "a range of commits one of whose ends its group no longer lists",
    { commits: none, since },
    atRange,
  ],
  [false, "a range of commits its group lists", { commits: rangeRead, since: null }, atRange],
  [false, "no commit", { commits: none, since: null }, undefined],
  [false, "all that's new on the base", { commits: none, since: null }, "newOnBase"],
  [
    true,
    "the changes since the last review, with no worktree reviewed",
    { commits: oneRead, since: null },
    "sinceReview",
  ],
  [
    false,
    "the changes since the last review, of a worktree reviewed",
    { commits: none, since },
    "sinceReview",
  ],
  [
    false,
    "the changes since the last review, not read yet",
    { commits: none, since: undefined },
    "sinceReview",
  ],
] as const)("it's %j that the selection is gone, of %s", (gone, _, selected, narrowed) => {
  expect(selectionGone(selected, narrowed)).toBe(gone);
});
