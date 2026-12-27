import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { commitOf, comparisonOf, fixLogin, originMain } from "../test/compared";
import { commitSections } from "./commit-lists";
import type { CommitSection } from "./commit-lists";
import { canStep, commitStepper } from "./commit-steps";
import type { CommitStep } from "./commit-steps";
import type { Selected } from "./tab-state";

type Stepping = Parameters<typeof commitStepper>[0];

const steps = fc.constantFrom<CommitStep>(1, -1);

// The branch's groups of commits, whose first page lists as many as given, and the later ones 100.
function listedBy(first: number, sections = commitSections(comparisonOf())): CommitSection[] {
  return sections.map((section) => ({ ...section, first }));
}

function hashesOf(count: number): string[] {
  return Array.from({ length: count }, (_, place) => `c${place}`);
}

// What steps through as many commits, c0 the newest of them, listed in the groups, from what's
// selected, and what it did.
function stepper(count: number, selected: Selected | undefined, given: Partial<Stepping> = {}) {
  const hashes = hashesOf(count);
  const onSelect = vi.fn<Stepping["onSelect"]>();
  const onFailed = vi.fn<Stepping["onFailed"]>();
  const onSelected = vi.fn<Stepping["onSelect"]>();

  const list = vi.fn<Stepping["list"]>(async ({ skip, limit }) => {
    await Promise.resolve();

    return {
      commits: hashes.slice(skip, skip + limit).map((hash) => commitOf({ hash })),
      more: hashes.length > skip + limit,
    };
  });

  const step = commitStepper({
    directory: "/repository",
    client: {
      fetchQuery: async ({ queryFn }) => {
        const read = await queryFn();

        return read;
      },
    },
    list,
    selected,
    sections: listedBy(2),
    onSelect,
    onFailed,
    ...given,
  });

  return { step, list, onSelect, onFailed, onSelected };
}

// Runs the step, which waits for nothing but what's listed, and tells what it selected, one
// commit at most, and how many commits each page it read skips.
async function stepped(
  { step, list, onSelect, onSelected }: ReturnType<typeof stepper>,
  by: CommitStep,
) {
  step(by, onSelected);
  await new Promise((resolve) => {
    setImmediate(resolve);
  });

  return {
    selected: onSelect.mock.calls.map(([commit]) => commit),
    skipped: list.mock.calls.map(([{ skip }]) => skip),
  };
}

// A group's commits, as many as the first page lists, and two of them, or one twice.
const rows = fc
  .record({ count: fc.integer({ min: 1, max: 260 }), first: fc.integer({ min: 1, max: 50 }) })
  .chain(({ count, first }) =>
    fc.record({
      count: fc.constant(count),
      first: fc.constant(first),
      ends: fc.tuple(fc.nat({ max: count - 1 }), fc.nat({ max: count - 1 })),
    }),
  );

test("the older commit is the one listed after those selected, and the newer the one before them, however many pages list them, and there's none past either end", async () => {
  await fc.assert(
    fc.asyncProperty(rows, steps, async ({ count, first, ends }, by) => {
      const [one, other] = ends;
      const selected = { group: "commits", anchor: `c${one}`, reached: `c${other}` } as const;
      const older = hashesOf(count).slice(Math.max(one, other) + 1);
      const newer = hashesOf(count).slice(0, Math.min(one, other));
      const beside = { "1": older.slice(0, 1), "-1": newer.slice(-1) }[by];
      const read = await stepped(stepper(count, selected, { sections: listedBy(first) }), by);

      expect(read.selected.map(({ hash }) => hash)).toStrictEqual(beside);
    }),
  );
});

test.each<[string, Selected | undefined, CommitStep, string[]]>([
  ["the older than one commit", { group: "commits", hash: "c1" }, 1, ["c2"]],
  ["the newer than one commit", { group: "commits", hash: "c1" }, -1, ["c0"]],
  ["the newer than the newest", { group: "commits", hash: "c0" }, -1, []],
  ["the older than the oldest", { group: "commits", hash: "c4" }, 1, []],
  ["the newer than one that's gone", { group: "commits", hash: "gone" }, -1, []],
  ["the older than one that's gone", { group: "commits", hash: "gone" }, 1, []],
  ["the older from all of them", "commits", 1, ["c0"]],
  ["the newer from all of them", "commits", -1, ["c4"]],
  ["the older before anything's selected", undefined, 1, ["c0"]],
  ["the older than the uncommitted changes", "uncommitted", 1, ["c0"]],
  ["the newer than the uncommitted changes", "uncommitted", -1, []],
  ["the older than the changes since the last review", "sinceReview", 1, ["c0"]],
  ["the newer than the changes since the last review", "sinceReview", -1, []],
])("%s of five", async (_, from, by, beside) => {
  const stepping = stepper(5, from);
  const { selected } = await stepped(stepping, by);

  expect(selected).toStrictEqual(beside.map((hash) => ({ group: "commits", hash })));
  expect(stepping.onSelected.mock.calls).toStrictEqual(stepping.onSelect.mock.calls);
  expect(stepping.onFailed).not.toHaveBeenCalled();
});

test.each<[Selected, CommitStep, string]>([
  ["newOnBase", 1, "c0"],
  ["newOnBase", -1, "c2"],
  [{ group: "newOnBase", hash: "c1" }, 1, "c2"],
])(
  "from what's new on the base, as %o, a step of %i is to one of those",
  async (from, by, hash) => {
    const stepping = stepper(3, from, { sections: listedBy(10) });
    const { selected } = await stepped(stepping, by);

    expect(selected).toStrictEqual([{ group: "newOnBase", hash }]);
    expect(stepping.list.mock.calls).toMatchObject([[{ to: originMain.commit }]]);
  },
);

test("there's no oldest to start from in a history listed without an end, as a branch's without a base", async () => {
  const sections = listedBy(5, commitSections(comparisonOf({ base: null, ahead: 0 })));
  const from = { group: "commits", hash: "c1" } as const;

  await expect(stepped(stepper(5, "commits", { sections }), -1)).resolves.toStrictEqual({
    selected: [],
    skipped: [],
  });
  await expect(stepped(stepper(5, "commits", { sections }), 1)).resolves.toMatchObject({
    selected: [{ hash: "c0" }],
  });
  await expect(stepped(stepper(5, from, { sections }), -1)).resolves.toMatchObject({
    selected: [{ hash: "c0" }],
  });
});

test("without a base, there's nothing new on it to step through", async () => {
  const sections = listedBy(5, commitSections(comparisonOf({ base: null, ahead: 0 })));
  const stepping = stepper(5, "newOnBase", { sections });

  await expect(stepped(stepping, -1)).resolves.toStrictEqual({ selected: [], skipped: [] });
  expect(stepping.onFailed).not.toHaveBeenCalled();
});

test.each<[string, Selected, CommitStep, number[]]>([
  ["one before the page's last to the older", { group: "commits", hash: "c1" }, 1, [0]],
  ["the newest to a newer", { group: "commits", hash: "c0" }, -1, [0]],
  ["all of them to the newest", "commits", 1, [0]],
  ["the page's last to the older", { group: "commits", hash: "c2" }, 1, [0, 3]],
  ["all of them to the oldest", "commits", -1, [0, 3, 103]],
])("no more pages are read than it takes from %s", async (_, selected, by, skipped) => {
  const read = await stepped(stepper(150, selected, { sections: listedBy(3) }), by);

  expect(read.skipped).toStrictEqual(skipped);
});

test("a history too long to read isn't read to its end", async () => {
  const { selected, skipped } = await stepped(stepper(5000, "commits"), -1);

  expect(selected).toStrictEqual([]);
  expect(skipped).toHaveLength(20);
});

test("a step selects the commit, of those listed in the directory, and then tells of it", async () => {
  const stepping = stepper(3, { group: "commits", hash: "c1" });
  const { step, list, onSelect, onSelected } = stepping;

  expect(step(1, onSelected)).toBe(true);

  await vi.waitFor(() => {
    expect(onSelected).toHaveBeenCalledExactlyOnceWith({ group: "commits", hash: "c2" });
  });
  expect(onSelect).toHaveBeenCalledExactlyOnceWith({ group: "commits", hash: "c2" });
  expect(onSelect).toHaveBeenCalledBefore(onSelected);
  expect(list.mock.calls[0]).toMatchObject([{ directory: "/repository", to: fixLogin.commit }]);
});

test("a step says why the commits can't be read, and selects nothing", async () => {
  const stepping = stepper(5, "commits", {
    list: vi.fn<Stepping["list"]>().mockRejectedValue(new Error("fatal: bad object")),
  });

  await expect(stepped(stepping, 1)).resolves.toMatchObject({ selected: [] });
  expect(stepping.onFailed).toHaveBeenCalledExactlyOnceWith("fatal: bad object");
  expect(stepping.onSelected).not.toHaveBeenCalled();
});

test("there's nothing to step through without commits", () => {
  const { step, list, onSelected } = stepper(5, "commits", { sections: [] });

  expect(step(1, onSelected)).toBe(false);
  expect(list).not.toHaveBeenCalled();
});

const selectedOf = fc.oneof(
  fc.constantFrom<Selected | undefined>(
    undefined,
    "commits",
    "newOnBase",
    "uncommitted",
    "sinceReview",
  ),
  fc.record({ group: fc.constantFrom("commits", "newOnBase"), hash: fc.constant("c0") }),
);

test("there's a commit to step to exactly where one of the two steps selects one, from everything, or from one commit", async () => {
  await fc.assert(
    fc.asyncProperty(selectedOf, fc.integer({ min: 1, max: 3 }), async (selected, count) => {
      const comparison = comparisonOf({ ahead: count, behind: count });
      const given = { sections: commitSections(comparison) };
      const older = await stepped(stepper(count, selected, given), 1);
      const newer = await stepped(stepper(count, selected, given), -1);

      expect(canStep(selected, comparison)).toBe([...older.selected, ...newer.selected].length > 0);
    }),
  );
});

// Nothing's read yet.
const notRead: undefined[] = [];

test("there's no commit to step to until what's compared is read, while the head has none, nor on a base with nothing new, and there is among the head's newest where it has none of its own", () => {
  const worktree = { name: "new-branch", ref: "refs/heads/new-branch", commit: null };
  const one = { group: "commits", hash: "c0" } as const;

  expect(canStep("commits", notRead[0])).toBe(false);
  expect(canStep("commits", comparisonOf({ worktree }))).toBe(false);
  expect(canStep("newOnBase", comparisonOf({ behind: 0 }))).toBe(false);
  expect(canStep(one, comparisonOf({ ahead: 0 }))).toBe(true);
});
