import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitGroup, selectable as selected } from "../test/committed-changes";
import { comparisonOf, feature } from "../test/compared";
import { filePath } from "../test/file-names";
import {
  changesLabel,
  commitsSelected,
  committedAway,
  endsOf,
  groupsShown,
  hasTabs,
  narrowedOf,
  sameSelected,
  seenAgain,
  seenOf,
  selectedOf,
  sinceReviewText,
  sinceYoursSaid,
  uncommittedCount,
  uncommittedText,
  uncommittedUnlisted,
} from "./selecting";
import type { Seen } from "./selecting";
import type { Selected } from "./tab-state";

const unborn = { name: "new-branch", ref: "refs/heads/new-branch", commit: null };

const none = { modified: [], untracked: [], staged: [] };
const some = { modified: ["a"], untracked: [], staged: [] };

const groupFiles = fc.uniqueArray(filePath, { maxLength: 4 });

test("the uncommitted changes change as many files as they have paths, a partly staged file counted once", () => {
  fc.assert(
    fc.property(groupFiles, groupFiles, groupFiles, (modified, untracked, staged) => {
      const paths = new Set([...modified, ...untracked, ...staged]);

      expect(uncommittedCount({ modified, untracked, staged })).toBe(paths.size);
    }),
    { examples: [[["a", "b"], [], ["a"]]] },
  );
});

test.each([
  [1, "1 file"],
  [2, "2 files"],
  [6, "6 files"],
])("the row of uncommitted changes to %i files says so, as %s at its end", (count, written) => {
  expect(uncommittedText(count)).toStrictEqual({ label: "Uncommitted changes", files: written });
});

test("the row of the uncommitted changes says there are none, without a count, while there are none", () => {
  expect(uncommittedText(0)).toStrictEqual({ label: "No uncommitted changes", files: undefined });
});

const { review } = { review: undefined };

const { here } = { here: undefined };

test.each([
  [0, review, "No changes since last review", undefined],
  [1, review, "Changes since last review", "1 file"],
  [6, review, "Changes since last review", "6 files"],
  [0, "threads" as const, "No changes since last sent", undefined],
  [6, "threads" as const, "Changes since last sent", "6 files"],
])(
  "the row of the changes since the last review, or since threads were last sent, to %i files, says as much of the %s: %j, with %j at its end",
  (count, of, label, files) => {
    expect(sinceReviewText(count, of, here)).toStrictEqual({ label, files });
  },
);

test("while commits are missing, the row of the changes since the last review never says there are none, but which aren't here", () => {
  const missing = "2 commits not here";
  const unchanged = sinceReviewText(0, "threads", missing);
  const changed = sinceReviewText(3, review, missing);

  expect([unchanged, changesLabel(unchanged)]).toStrictEqual([
    { label: "Changes since last sent", files: undefined, missing },
    "Changes since last sent, 2 commits not here",
  ]);
  expect([changed, changesLabel(changed)]).toStrictEqual([
    { label: "Changes since last review", files: "3 files" },
    "Changes since last review",
  ]);
});

test("what's changed since the viewer's review on GitHub is said on the pull request, whatever that did, by how many files it changes", () => {
  const given = ["approved", "changesRequested", "commented", "dismissed"] as const;

  expect(given.map((how) => sinceYoursSaid(4, how, { behind: 0, ahead: 2 }))).toStrictEqual(
    given.map(() => "4 files changed since your review"),
  );
  expect(sinceYoursSaid(1, "approved", here)).toBe("1 file changed since your review");
});

test("nothing's said on the pull request of what's changed since the viewer's review where nothing is, Commits has no row of it, that's of what was sent to an agent, or commits are missing", () => {
  const said = [
    sinceYoursSaid(0, "approved", { behind: 0, ahead: 0 }),
    sinceYoursSaid(here, "approved", { behind: 0, ahead: 0 }),
    sinceYoursSaid(4, "review", { behind: 0, ahead: 0 }),
    sinceYoursSaid(4, "threads", { behind: 0, ahead: 0 }),
    sinceYoursSaid(4, review, { behind: 0, ahead: 0 }),
    sinceYoursSaid(4, "approved", { behind: 1, ahead: 0 }),
    sinceYoursSaid(4, "approved", null),
  ];

  expect(said).toStrictEqual(said.map(() => here));
});

test.each<[number | undefined, Selected | undefined, boolean]>([
  [3, "commits", true],
  [3, { group: "commits", hash: "h1" }, true],
  [3, undefined, true],
  [3, "sinceReview", true],
  [3, "uncommitted", false],
  [0, "commits", false],
  [undefined, "commits", false],
])(
  "with uncommitted changes to %j files, and %j selected, Files doesn't list some of them: %s",
  (count, shown, unlisted) => {
    expect(uncommittedUnlisted(count, shown)).toBe(unlisted);
  },
);

test.each<[Selected | undefined, unknown]>([
  ["uncommitted", undefined],
  ["commits", undefined],
  [undefined, undefined],
  ["newOnBase", "newOnBase"],
  ["sinceReview", "sinceReview"],
  [
    { group: "commits", hash: "h1" },
    { group: "commits", hash: "h1" },
  ],
])("with %j selected, the committed files are narrowed to %j", (shown, narrowed) => {
  expect(narrowedOf(shown)).toStrictEqual(narrowed);
});

test("a commit or a range of them is selected in Commits where neither the changes of the worktree nor all of a group of commits are", () => {
  const commit = { group: "commits", hash: "h1" } as const;
  const range = { group: "commits", anchor: "h1", reached: "h3" } as const;

  expect(commitsSelected(commit)).toBe(commit);
  expect(commitsSelected(range)).toBe(range);
  expect(
    (["uncommitted", "sinceReview", "commits", "newOnBase", undefined] as const).map(
      commitsSelected,
    ),
  ).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
});

test.each([
  ["the comparison is read and its head has a commit", comparisonOf(), true],
  ["the head picked has a commit", comparisonOf({ head: feature }), true],
  ["HEAD has no commit", comparisonOf({ worktree: unborn, mergeBase: null }), false],
  ["the comparison can't be read", undefined, false],
])("the sidebar has its tabs where %s: %s", (_, comparison, tabbed) => {
  expect(hasTabs(comparison)).toBe(tabbed);
});

test("a range of commits selected goes from the commit it was selected from to the one it reaches, and a commit from itself to itself", () => {
  expect(endsOf({ group: "commits", anchor: "h1", reached: "h3" })).toStrictEqual({
    anchor: "h1",
    reached: "h3",
  });
  expect(endsOf({ group: "commits", hash: "h1" })).toStrictEqual({ anchor: "h1", reached: "h1" });
});

// The uncommitted changes, some or none.
const someOrNone = fc.constantFrom(some, none);

test("a tab keeps what it selected, while the head is the worktree, whatever is uncommitted", () => {
  fc.assert(
    fc.property(selected, someOrNone, (kept, changes) => {
      expect(selectedOf(kept, comparisonOf(), changes)).toBe(kept);
    }),
  );
});

test.each<[string, Parameters<typeof selectedOf>[2], number, Selected]>([
  ["the uncommitted changes, where there are some", some, 2, "uncommitted"],
  ["COMMITS's heading, where there are none and the branch has commits", none, 2, "commits"],
  [
    "the uncommitted changes, where there are none and the branch has no commits",
    none,
    0,
    "uncommitted",
  ],
])("a tab starts with %s", (_, uncommitted, ahead, starts) => {
  expect(selectedOf(undefined, comparisonOf({ ahead }), uncommitted)).toBe(starts);
});

// Anything that can be selected in Commits but the uncommitted changes.
const committed = selected.filter((each) => each !== "uncommitted");

test("with a head other than the worktree, which has no uncommitted changes, nor any since a review, COMMITS's heading is selected in their place, as a tab starts, and anything else as kept", () => {
  const compared = committed.filter((each) => each !== "sinceReview");

  fc.assert(
    fc.property(compared, someOrNone, (kept, changes) => {
      const comparison = comparisonOf({ head: feature });

      expect(selectedOf("uncommitted", comparison, changes)).toBe("commits");
      expect(selectedOf("sinceReview", comparison, changes)).toBe("commits");
      expect(selectedOf(undefined, comparison, changes)).toBe("commits");
      expect(selectedOf(kept, comparison, changes)).toBe(kept);
    }),
  );
});

test("without tabs, as while HEAD has no commit or the comparison can't be read, the uncommitted changes are all there is to select", () => {
  fc.assert(
    fc.property(fc.option(selected, { nil: undefined }), (kept) => {
      expect(selectedOf(kept, comparisonOf({ worktree: unborn, mergeBase: null }), none)).toBe(
        "uncommitted",
      );
      expect(selectedOf(kept, undefined, some)).toBe("uncommitted");
    }),
  );
});

test("what Files lists is the worktree's groups while the uncommitted changes are selected", () => {
  expect(groupsShown("uncommitted")).toStrictEqual(["modified", "untracked", "staged"]);
});

test("what Files lists is the committed files while anything else is selected", () => {
  fc.assert(
    fc.property(committed, (shown) => {
      expect(groupsShown(shown)).toStrictEqual(["committed"]);
    }),
  );
});

test("the worktree is seen at its HEAD, with whether anything's uncommitted, once its changes are listed at the commit the comparison has HEAD at", () => {
  const comparison = comparisonOf();
  const head = comparison.worktree.commit;

  expect(seenOf({ ...some, head }, comparison)).toStrictEqual({ head, uncommitted: true });
  expect(seenOf({ ...none, head }, comparison)).toStrictEqual({ head, uncommitted: false });
});

test.each([
  ["listed at another commit than the comparison's", { ...none, head: "ffff0000" }, comparisonOf()],
  ["listed before HEAD had a commit", { ...none, head: null }, comparisonOf({ worktree: unborn })],
  ["compared with another head", { ...none, head: "aaaa1111" }, comparisonOf({ head: feature })],
  ["without a comparison", { ...none, head: "aaaa1111" }, undefined],
])("the worktree isn't seen with its changes %s", (_, uncommitted, comparison) => {
  expect(seenOf(uncommitted, comparison)).toBeUndefined();
});

const seen: fc.Arbitrary<Seen> = fc.record({
  head: fc.constantFrom("aaaa1111", "bbbb2222"),
  uncommitted: fc.boolean(),
});

test("the worktree's seen again with the same HEAD, and the same whether anything's uncommitted", () => {
  fc.assert(
    fc.property(seen, (now) => {
      expect(seenAgain(now, { ...now })).toBe(true);
    }),
  );
});

test("the worktree isn't seen again with another HEAD, or otherwise whether anything's uncommitted, nor where it wasn't seen before", () => {
  fc.assert(
    fc.property(seen, (now) => {
      expect(seenAgain(now, { ...now, head: `${now.head}0` })).toBe(false);
      expect(seenAgain(now, { ...now, uncommitted: !now.uncommitted })).toBe(false);
      expect(seenAgain(now)).toBe(false);
    }),
  );
});

test("the uncommitted changes are committed away once HEAD moves and leaves nothing uncommitted where something was", () => {
  const before = { head: "aaaa1111", uncommitted: true };

  expect(committedAway(before, { head: "bbbb2222", uncommitted: false })).toBe(true);
});

test.each<[string, Seen | undefined, Seen]>([
  [
    "HEAD stays, as once they're discarded",
    { head: "aaaa1111", uncommitted: true },
    { head: "aaaa1111", uncommitted: false },
  ],
  [
    "something's left uncommitted",
    { head: "aaaa1111", uncommitted: true },
    { head: "bbbb2222", uncommitted: true },
  ],
  [
    "nothing was uncommitted",
    { head: "aaaa1111", uncommitted: false },
    { head: "bbbb2222", uncommitted: false },
  ],
  ["the worktree wasn't seen before", undefined, { head: "bbbb2222", uncommitted: false }],
])("the uncommitted changes aren't committed away where %s", (_, before, now) => {
  expect(committedAway(before, now)).toBe(false);
});

// What's selected in Commits, of a few commits, by hashes that may be the names of the rest.
const someSelected: fc.Arbitrary<Selected> = fc.oneof(
  fc.constantFrom<Selected>("uncommitted", "sinceReview", "commits", "newOnBase"),
  fc.record(
    { group: commitGroup, hash: fc.constantFrom("a1b2c3d", "e4f5a6b", "commits") },
    { noNullPrototype: true },
  ),
  fc.constantFrom<Selected>(
    { group: "commits", anchor: "a1b2c3d", reached: "e4f5a6b" },
    { group: "commits", anchor: "e4f5a6b", reached: "a1b2c3d" },
    { group: "commits", anchor: "a1b2c3d", reached: "commits" },
    { group: "newOnBase", anchor: "a1b2c3d", reached: "e4f5a6b" },
  ),
);

test("what's selected in Commits, if anything, is the other where it reads the same, though not the same object", () => {
  fc.assert(
    fc.property(fc.option(someSelected, { nil: undefined }), someSelected, (one, other) => {
      expect(sameSelected(one, other)).toBe(JSON.stringify(one) === JSON.stringify(other));
      expect(sameSelected(other, structuredClone(other))).toBe(true);
    }),
  );
});
