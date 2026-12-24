import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  committedFiles,
  comparisonOf,
  failedRead,
  readOf,
  readsOf,
  selectedCommit,
  selectedRange,
  uncommittedChanges,
} from "../test/compared";
import { filePath } from "../test/file-names";
import {
  barShown,
  commitsReadOf,
  committedIn,
  comparedOf,
  comparisonIn,
  groupsOf,
  listingIn,
  narrowingReadOf,
  sectionsOf,
} from "./compared-model";
import type { CommitsRead, Compared, Read, Reads } from "./compared-model";
import type { Uncommitted } from "./selecting";

const worktree = { modified: ["m", "both"], untracked: ["u"], staged: ["s", "both"] };
const commit = selectedCommit({ short: "a1b2c3d" });

// What's read of something, still being read, though it was read before, where given.
function pendingRead<Data = never>(data?: Data): Read<Data> {
  return { isPending: true, data, error: null };
}

// The commits as they show of what's read of them, while nothing's read of them before.
function shownOf(reads: Reads): CommitsRead | undefined {
  const { read, otherwise } = commitsReadOf(reads);

  return read ?? otherwise;
}

// The commits as read of all that's given, once they are.
function commitsRead(given: Partial<Reads> = {}): Extract<CommitsRead, { comparison: object }> {
  const read = shownOf(readsOf(given));

  if (read?.comparison === undefined) {
    throw new Error("The commits aren't read.");
  }

  return read;
}

// What's compared of the worktree's changes as listed and the commits as they show, once it is.
function comparedNow(changes: Uncommitted, commits: CommitsRead): Compared {
  const compared = comparedOf(changes, commits);

  if (compared === undefined) {
    throw new Error("What's compared isn't read.");
  }

  return compared;
}

test.each<[string, Partial<Reads>]>([
  ["the comparison", { comparison: pendingRead() }],
  ["the comparison, read before", { comparison: pendingRead(comparisonOf()) }],
  ["what narrows the committed files", { narrowing: pendingRead() }],
  ["the committed files", { files: pendingRead() }],
  ["the committed files, read before", { files: pendingRead(committedFiles) }],
])("a tab compares nothing until it has read %s", (_, given) => {
  const compared = comparedOf(uncommittedChanges, shownOf(readsOf(given)));

  expect(compared).toBeUndefined();
  expect(groupsOf(compared, "")).toStrictEqual([]);
  expect(sectionsOf(compared)).toStrictEqual([]);
  expect([listingIn(compared), comparisonIn(compared), committedIn(compared)]).toStrictEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

test("a tab compares nothing until the worktree's changes are listed", () => {
  expect(comparedOf(undefined, commitsRead())).toBeUndefined();
});

test.each<[string, Partial<Reads>]>([
  ["the comparison", {}],
  ["what narrows the committed files", { comparison: readOf(comparisonOf()) }],
  [
    "the committed files",
    { comparison: readOf(comparisonOf()), narrowing: readOf({ kind: "all" }) },
  ],
])("while %s is read, what was read of the commits before stays shown", (_, read) => {
  const reads = {
    comparison: pendingRead(),
    narrowing: pendingRead(),
    files: pendingRead(),
    ...read,
  };

  expect(commitsReadOf(readsOf(reads))).toStrictEqual({ read: undefined, otherwise: undefined });
});

test.each([
  ["the comparison", { comparison: failedRead("git failed") }],
  [
    "the comparison, with nothing else read",
    { comparison: failedRead("git failed"), narrowing: pendingRead(), files: pendingRead() },
  ],
  ["the commit selected", { narrowing: failedRead("git failed"), files: pendingRead() }],
] as const)(
  "a tab where %s can't be read, with nothing read of its commits before, lists the worktree's changes, and says why",
  (_, given) => {
    const shown = shownOf(readsOf({ ...given, selected: "commits" }));
    const compared = comparedOf(uncommittedChanges, shown);

    expect(compared).toStrictEqual({
      comparison: undefined,
      selected: "uncommitted",
      names: ["modified", "untracked", "staged"],
      listing: { ...worktree, committed: [] },
      uncommitted: uncommittedChanges,
      sections: [],
      committed: undefined,
      sinceReview: undefined,
    });
    expect(groupsOf(compared, "").map(({ heading }) => heading)).toStrictEqual([
      "MODIFIED FILES (2)",
      "UNTRACKED FILES (1)",
      "STAGED FILES (2)",
    ]);
    expect(barShown(shown)).toStrictEqual({ kind: "failed", message: "git failed" });
  },
);

test("what was read of the commits before stays shown once the commit selected can't be read again, as it may be there still, and not once the comparison can't be", () => {
  expect(commitsReadOf(readsOf({ narrowing: failedRead("git failed") })).read).toBeUndefined();
  expect(
    commitsReadOf(readsOf({ comparison: failedRead("git failed") })).otherwise,
  ).toBeUndefined();
});

const since = {
  reviewed: { tree: "7777aaaa", sent: 1_700_000_000_000 },
  from: "1111eeee",
  now: "8888bbbb",
};

const sinceReview = { kind: "sinceReview", ...since } as const;
const atCommit = { group: "commits", hash: commit.hash } as const;
const noCommits = { commit: null, range: null };

test("what narrows the committed files is read with the commit selected, whatever's read of the changes since the last review", () => {
  const narrowing = { kind: "commit", group: "commits", commit } as const;

  expect(
    narrowingReadOf(atCommit, readOf({ commit, range: null }), failedRead("git failed")),
  ).toStrictEqual(readOf(narrowing));
  expect(narrowingReadOf(undefined, readOf(noCommits), pendingRead())).toStrictEqual(
    readOf({ kind: "all" }),
  );
  expect(narrowingReadOf(atCommit, pendingRead(), readOf(since))).toStrictEqual(pendingRead());
  expect(narrowingReadOf(atCommit, failedRead("git failed"), readOf(since))).toStrictEqual(
    failedRead("git failed"),
  );
});

test("what narrows the committed files is read with the range of commits selected", () => {
  const atRange = { group: "commits", anchor: "1111aaaa2222", reached: "3333cccc4444" } as const;
  const range = selectedRange();

  expect(
    narrowingReadOf(atRange, readOf({ commit: null, range }), failedRead("git failed")),
  ).toStrictEqual(readOf({ kind: "range", selected: atRange, commits: range }));
});

test("what narrows the committed files is read with the changes since the last review while those are selected, whatever's read of a commit", () => {
  expect(narrowingReadOf("sinceReview", failedRead("git failed"), readOf(since))).toStrictEqual(
    readOf(sinceReview),
  );
  expect(narrowingReadOf("sinceReview", readOf(noCommits), pendingRead())).toStrictEqual(
    pendingRead(),
  );
  expect(narrowingReadOf("sinceReview", readOf(noCommits), failedRead("git failed"))).toStrictEqual(
    failedRead("git failed"),
  );
});

const groupFiles = fc.uniqueArray(filePath, { maxLength: 3 });

// The worktree's uncommitted changes, as listed at a commit or none.
const listedChanges = fc.record(
  {
    modified: groupFiles,
    untracked: groupFiles,
    staged: groupFiles,
    head: fc.option(fc.constantFrom("aaaa1111", "bbbb2222"), { nil: null }),
  },
  { noNullPrototype: true },
);

// The commits of a tab as read, with what was selected as they were: all its committed files, or
// those of a commit.
const readCommits = fc.constantFrom(
  commitsRead({ selected: "uncommitted" }),
  commitsRead({ selected: "commits" }),
  commitsRead({
    selected: { group: "commits", hash: commit.hash },
    narrowing: readOf({ kind: "commit", group: "commits", commit }),
  }),
);

test("the worktree's changes show as last listed, whatever's shown of the commits, which stay as they were read", () => {
  fc.assert(
    fc.property(listedChanges, readCommits, (listed, commits) => {
      const compared = comparedNow(listed, commits);

      expect(compared.uncommitted).toStrictEqual(listed);
      expect(compared.comparison).toBe(commits.comparison);
      expect(compared.sections).toBe(commits.sections);
      expect(compared.committed).toBe(commits.committed);
    }),
  );
});

test("the worktree's changes show as last listed where the commits can't be read", () => {
  fc.assert(
    fc.property(listedChanges, (listed) => {
      const { head: _, ...files } = listed;
      const compared = comparedNow(listed, { comparison: undefined, failed: null });

      expect(compared.uncommitted).toStrictEqual(listed);
      expect(compared.listing).toStrictEqual({ ...files, committed: [] });
    }),
  );
});

test("the sidebar has the comparison's bar once it's read, though it couldn't be read again", () => {
  const bar = { kind: "bar", comparison: comparisonOf() };
  const stale = { isPending: false, data: comparisonOf(), error: new Error("stale") };

  expect(barShown(commitsRead())).toStrictEqual(bar);
  expect(barShown(commitsRead({ comparison: stale }))).toStrictEqual(bar);
});

test("the pickers and Swap take the comparison as read, once it is", () => {
  expect(comparisonIn(comparedNow(uncommittedChanges, commitsRead()))).toStrictEqual(
    comparisonOf(),
  );
});

test("the sidebar has nothing above its filter until the comparison is read", () => {
  expect(barShown()).toStrictEqual({ kind: "none" });
  expect(barShown({ comparison: undefined, failed: null })).toStrictEqual({ kind: "none" });
});
