import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchOf, commitOf, comparedCommit, comparisonOf, feature } from "../test/compared";
import { pickerList } from "./picker";

const hour = 60 * 60 * 1000;
const committed = 1_700_000_000;
const readAt = committed * 1000 + 3 * hour;

const fixLogin = branchOf("fix-login", { subject: "Fix é", worktree: "mushy-yak" });
const main = branchOf("main", { committed: committed - 23 * 60 * 60, commit: "ffff6666" });

const originMain = branchOf("origin/main", {
  ref: "refs/remotes/origin/main",
  committed: committed - 5 * 24 * 60 * 60,
});

const featureBranch = branchOf("feature", { subject: "" });
const branches = [fixLogin, featureBranch, main, originMain];
const listed = { branches, readAt };

const byDefault = {
  pick: "default",
  label: "Default: origin/main",
  detail: "The default branch of origin",
  commit: undefined,
};

test("the base's picker lists the default base, then the branches as given, but for the head", () => {
  expect(pickerList("base", comparisonOf(), { listed, typed: "", named: null })).toStrictEqual({
    rows: [
      byDefault,
      {
        pick: "refs/heads/feature",
        label: "feature",
        detail: "3h ago",
        commit: "eeee5555",
      },
      {
        pick: "refs/heads/main",
        label: "main",
        detail: "Work on main · 1d ago",
        commit: "ffff6666",
      },
      {
        pick: "refs/remotes/origin/main",
        label: "origin/main",
        detail: "Work on origin/main · 5d ago",
        commit: "eeee5555",
      },
    ],
    more: 0,
  });
});

test("a picker lists a branch without a commit by its name, with nothing of a commit under it, and no commit to count its distance by", () => {
  const without = { commit: null, subject: "", committed: null };
  const gone = branchOf("gone", without);
  const elsewhere = branchOf("elsewhere", { ...without, worktree: "mushy-yak" });

  const { rows } = pickerList("head", comparisonOf(), {
    listed: { branches: [gone, elsewhere], readAt },
    typed: "",
    named: null,
  });

  expect(rows.slice(1)).toStrictEqual([
    { pick: "refs/heads/gone", label: "gone", detail: "", commit: undefined },
    { pick: "refs/heads/elsewhere", label: "elsewhere", detail: "mushy-yak", commit: undefined },
  ]);
});

test("the head's picker lists the worktree for its default, and leaves out no branch", () => {
  const { rows, more } = pickerList("head", comparisonOf(), { listed, typed: "", named: null });

  expect(rows.map(({ pick, label }) => [pick, label])).toStrictEqual([
    ["worktree", "Default: fix-login"],
    ["refs/heads/fix-login", "fix-login"],
    ["refs/heads/feature", "feature"],
    ["refs/heads/main", "main"],
    ["refs/remotes/origin/main", "origin/main"],
  ]);
  expect(rows[1]).toHaveProperty("detail", "Fix é · 3h ago · mushy-yak");
  expect(more).toBe(0);
});

// The picks of the rows of the picker of one of the two, with nothing typed.
function picksOf(
  picking: Parameters<typeof pickerList>[0],
  comparison: Parameters<typeof pickerList>[1],
): string[] {
  return pickerList(picking, comparison, { listed, typed: "", named: null }).rows.map(
    ({ pick }) => pick,
  );
}

test.each([
  [
    "a branch picked as the head, and not the one checked out",
    comparisonOf({ head: feature }),
    ["default", "refs/heads/fix-login", "refs/heads/main", "refs/remotes/origin/main"],
  ],
  [
    "no branch while the head is a commit",
    comparisonOf({ head: comparedCommit("1234abcd") }),
    ["default", ...branches.map(({ ref }) => ref)],
  ],
  [
    "the default row where there's no default base",
    comparisonOf({ base: null, defaultBase: null }),
    ["refs/heads/feature", "refs/heads/main", "refs/remotes/origin/main"],
  ],
])("the base's picker leaves out %s", (_, comparison, picks) => {
  expect(picksOf("base", comparison)).toStrictEqual(picks);
});

test("the base's picker names the default base, whatever base is picked", () => {
  const comparison = comparisonOf({
    base: feature,
    picked: { base: "refs/heads/feature", head: "worktree" },
  });

  const { rows } = pickerList("base", comparison, { listed, typed: "", named: null });

  expect(rows[0]).toStrictEqual(byDefault);
});

test("a picker lists its default alone until the branches are listed", () => {
  expect(
    pickerList("base", comparisonOf(), { listed: undefined, typed: "", named: null }),
  ).toStrictEqual({ rows: [byDefault], more: 0 });
});

test.each([
  ["MAIN", ["refs/heads/main", "refs/remotes/origin/main"]],
  ["origin/", ["refs/remotes/origin/main"]],
  ["Fix", ["worktree", "refs/heads/fix-login"]],
  ["DEFAULT", ["worktree"]],
  ["heads", []],
  ["Work on", []],
  ["mushy", []],
])(
  "a picker with %j typed lists only what has it in its name, whatever its case",
  (typed, picks) => {
    const { rows, more } = pickerList("head", comparisonOf(), { listed, typed, named: null });

    expect(rows.map(({ pick }) => pick)).toStrictEqual(picks);
    expect(more).toBe(0);
  },
);

const named = commitOf({ hash: "a1b2c3d4e5f6", short: "a1b2c3d", subject: "Fix the login" });

const commitRow = {
  pick: "a1b2c3d4e5f6",
  label: "Commit a1b2c3d",
  detail: "Fix the login",
  commit: undefined,
};

test("a picker offers the commit what's typed names last, under the branches with it in them", () => {
  expect(
    pickerList("base", comparisonOf(), { listed, typed: "main", named }).rows.map(
      ({ label }) => label,
    ),
  ).toStrictEqual(["Default: origin/main", "main", "origin/main", "Commit a1b2c3d"]);
  expect(pickerList("head", comparisonOf(), { listed, typed: "HEAD~3", named })).toStrictEqual({
    rows: [commitRow],
    more: 0,
  });
});

test.each([
  ["nothing is typed", "", named],
  ["what's typed names none", "main", null],
  ["what's typed isn't read yet", "main", undefined],
])("a picker offers no commit while %s", (_, typed, commit) => {
  const { rows } = pickerList("base", comparisonOf(), { listed, typed, named: commit });

  expect(rows.at(-1)).toHaveProperty("label", "origin/main");
  expect(rows.map(({ pick }) => pick)).not.toContain(named.hash);
});

// As many branches, the most recently committed to first.
function manyBranches(count: number) {
  return Array.from({ length: count }, (_, index) => branchOf(`topic/${index}`));
}

test.each([
  [99, 99, 0],
  [100, 100, 0],
  [101, 100, 1],
  [250, 100, 150],
])("a picker of %i branches shows the first %i, and says %i more", (count, shown, more) => {
  const many = manyBranches(count);

  const list = pickerList("head", comparisonOf(), {
    listed: { branches: many, readAt },
    typed: "",
    named,
  });

  expect(list.rows.map(({ pick }) => pick)).toStrictEqual([
    "worktree",
    ...many.slice(0, shown).map(({ ref }) => ref),
  ]);
  expect(list.more).toBe(more);
});

test("a picker counts only the branches with what's typed in them, and shows the commit after them", () => {
  const many = [...manyBranches(120), branchOf("other"), ...manyBranches(5)];

  const list = pickerList("head", comparisonOf(), {
    listed: { branches: many, readAt },
    typed: "TOPIC",
    named,
  });

  expect(list.rows).toHaveLength(101);
  expect(list.rows.at(-1)).toStrictEqual(commitRow);
  expect(list.rows.map(({ label }) => label)).not.toContain("other");
  expect(list.more).toBe(25);
});

const branchName = fc.stringMatching(/^[a-zA-Zé中/-]{1,8}$/u);

// A branch's name, and the name as typed, in one case or the other.
const nameAndTyped = fc
  .tuple(branchName, fc.boolean())
  .map(([name, upper]): [string, string] => [
    name,
    upper ? name.toUpperCase() : name.toLowerCase(),
  ]);

const detached = comparisonOf({ worktree: comparedCommit("1234abcd") });

// What the head's picker calls its rows, of the branches with the names, with the text typed.
function labelsOf(names: readonly string[], typed: string): string[] {
  const { rows } = pickerList("head", detached, {
    listed: { branches: names.map((name) => branchOf(name)), readAt },
    typed,
    named: null,
  });

  return rows.map(({ label }) => label);
}

test("a picker lists each branch with what's typed in its name once, in the order given", () => {
  fc.assert(
    fc.property(
      fc.array(branchName, { maxLength: 4 }),
      nameAndTyped,
      fc.array(branchName, { maxLength: 4 }),
      (before, [name, typed], after) => {
        const names = [...new Set([...before, name, ...after])];
        const labels = labelsOf(names, typed);
        const all = labelsOf(names, "");

        expect(labels).toContain(name);
        expect(all).toStrictEqual(["Default: 1234abc", ...names]);
        expect(all.filter((label) => labels.includes(label))).toStrictEqual(labels);
      },
    ),
  );
});
