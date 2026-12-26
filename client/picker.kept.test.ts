import { expect, test } from "vitest";

import {
  branchOf,
  commitOf,
  comparedCommit,
  comparisonOf,
  feature,
  fixLogin,
  originMain,
} from "../test/compared";
import type { Comparison } from "./comparison";
import { isKept, keptWith, pickerList } from "./picker";
import type { PickerRow, Picking } from "./picker";

const listed = {
  branches: [
    branchOf("fix-login"),
    branchOf("feature"),
    branchOf("main"),
    branchOf("gone", { commit: null }),
    branchOf("origin/main", { ref: "refs/remotes/origin/main" }),
  ],
  readAt: 0,
};

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "next",
  repository: "Ada/App",
  host: "github.com",
  isGitHub: true,
};

const notFetched = "Pull request #12's base, next in Ada/App, isn't fetched";

const keptMain: Partial<Comparison> = { defaultFrom: "kept", defaultBase: originMain };

function rowsOf(comparison: Comparison, picking: Picking = "base"): PickerRow[] {
  return pickerList(picking, comparison, { listed, typed: "a", named: commitOf() }).rows;
}

// What each row keeps, by its label, of those that keep anything.
function keptBy(comparison: Comparison, picking: Picking = "base"): [string, string | null][] {
  return rowsOf(comparison, picking).flatMap((row): [string, string | null][] => {
    const kept = keptWith(row, picking, comparison);

    return kept?.branch === fixLogin.ref ? [[row.label, kept.base]] : [];
  });
}

test.each([
  ["kept", null, "Kept for fix-login"],
  ["kept", pullRequest, "Kept for fix-login"],
  ["pullRequest", pullRequest, "Base of pull request #12"],
  ["paseo", null, "Paseo's base for the worktree"],
  ["remote", null, "The default branch of origin"],
  ["usual", null, ""],
  ["namesake", pullRequest, "May not be the base of pull request #12, next in Ada/App"],
  ["paseo", pullRequest, notFetched],
  ["remote", pullRequest, notFetched],
  ["usual", pullRequest, notFetched],
] as const)(
  "the default base's row says where it comes from, or that it isn't known to be the pull request's, from %j, with the pull request %j: %j",
  (defaultFrom, of, says) => {
    const [first] = rowsOf(comparisonOf({ defaultFrom, pullRequest: of }));

    expect(first).toHaveProperty("label", "Default: origin/main");
    expect(first).toHaveProperty("detail", says);
  },
);

test("the head's default says nothing of where a base comes from", () => {
  const [first] = pickerList("head", comparisonOf(keptMain), {
    listed,
    typed: "",
    named: null,
  }).rows;

  expect(first).toHaveProperty("label", "Default: fix-login");
  expect(first).toHaveProperty("detail", "");
});

test("keeping a row of the base's picker keeps its branch for the one checked out, unless it's the default's, a commit's, or that of a branch without a commit", () => {
  expect(rowsOf(comparisonOf()).map(({ label }) => label)).toStrictEqual([
    "Default: origin/main",
    "feature",
    "main",
    "origin/main",
    "Commit a1b2c3d",
  ]);
  expect(keptBy(comparisonOf())).toStrictEqual([
    ["feature", "refs/heads/feature"],
    ["main", "refs/heads/main"],
    ["origin/main", "refs/remotes/origin/main"],
  ]);
});

test("the row of the base kept is marked, whatever's picked, and keeping it again forgets it", () => {
  const picked = { base: "refs/heads/feature", head: "worktree" };
  const comparison = comparisonOf({ ...keptMain, base: feature, picked });
  const marked = rowsOf(comparison).filter((row) => isKept(row, "base", comparison));

  expect(marked.map(({ label }) => label)).toStrictEqual(["origin/main"]);
  expect(keptBy(comparison)).toContainEqual(["origin/main", null]);
  expect(keptBy(comparison)).toContainEqual(["main", "refs/heads/main"]);
});

test("no row is marked as kept where the default base isn't, nor in the head's picker", () => {
  const other = comparisonOf({ defaultFrom: "paseo" });
  const none = comparisonOf({ base: null, defaultBase: null, defaultFrom: null });
  const kept = comparisonOf(keptMain);

  expect(rowsOf(other).filter((row) => isKept(row, "base", other))).toStrictEqual([]);
  expect(rowsOf(none).filter((row) => isKept(row, "base", none))).toStrictEqual([]);
  expect(rowsOf(kept, "head").filter((row) => isKept(row, "head", kept))).toStrictEqual([]);
});

test.each([
  ["in the head's picker", comparisonOf(), "head"],
  ["while the head is another branch", comparisonOf({ head: feature }), "base"],
  ["while HEAD is detached", comparisonOf({ worktree: comparedCommit("1234abcd") }), "base"],
] as const)("nothing can be kept %s", (_, comparison, picking) => {
  const rows = rowsOf(comparison, picking);

  expect(rows.filter((row) => keptWith(row, picking, comparison) !== undefined)).toStrictEqual([]);
});
