import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchRef } from "../test/branches";
import { basesIn, keepBaseRpc, keepingBases, sameBases } from "./kept-base";
import type { Metadata } from "./kept-review";

const key = "better-diff.bases";

const local = branchRef("refs/heads/");
const either = fc.oneof(local, branchRef("refs/remotes/"));
const kept = fc.dictionary(local, either, { noNullPrototype: true });

// What can't be read as a base kept for a branch: of what no worktree has checked out, or no branch.
const unread: fc.Arbitrary<[string, Metadata[string]]> = fc.oneof(
  fc.tuple(
    fc.constantFrom(
      "main",
      "refs/heads/",
      "refs/remotes/origin/main",
      "refs/tags/v1",
      "a refs/heads/b",
    ),
    either,
  ),
  fc.tuple(
    fc.constantFrom("refs/heads/unread"),
    fc.oneof(
      fc.constantFrom("", "main", "refs/heads/", "refs/remotes/", "refs/tags/v1", "a refs/heads/b"),
      fc.constantFrom(null, 1, true, ["refs/heads/a"], { base: "refs/heads/a" }),
    ),
  ),
);

test("a workspace's metadata keeps the bases it's set to keep", () => {
  fc.assert(
    fc.property(kept, (bases) => {
      expect(basesIn({ other: "kept", ...keepingBases(bases) })).toStrictEqual(bases);
    }),
  );
});

test("a workspace keeps nothing of the bases once there are none", () => {
  expect(keepingBases({})).toStrictEqual({ [key]: null });
});

test("the bases the plugin can't read are left out, and the others are read", () => {
  fc.assert(
    fc.property(kept, fc.array(unread), (bases, others) => {
      expect(basesIn({ [key]: { ...Object.fromEntries(others), ...bases } })).toStrictEqual(bases);
    }),
  );
});

test("a workspace whose metadata keeps no bases the plugin can read keeps none, whatever it keeps", () => {
  const noMetadata = undefined;

  expect(basesIn(noMetadata)).toStrictEqual({});
  expect(basesIn({ other: { "refs/heads/a": "refs/heads/b" } })).toStrictEqual({});

  for (const value of [null, "refs/heads/a", 1, ["refs/heads/a"], { bases: {} }]) {
    expect(basesIn({ [key]: value })).toStrictEqual({});
  }
});

test("the bases kept are the same as read again where they're of the same branches, or where neither is known", () => {
  const read = fc.option(kept);

  fc.assert(
    fc.property(read, read, (one, other) => {
      expect(sameBases(one, structuredClone(one))).toBe(true);
      expect(sameBases(one, other)).toBe(fc.stringify(one) === fc.stringify(other));
    }),
  );
});

test.each([
  ["a remote's branch", "refs/heads/a", "refs/remotes/origin/main", true],
  ["a local branch", "refs/heads/a", "refs/heads/main", true],
  ["none, as to forget one", "refs/heads/a", null, true],
  ["a tag", "refs/heads/a", "refs/tags/v1", false],
  ["a branch's short name", "refs/heads/a", "main", false],
  ["a base for a remote's branch", "refs/remotes/origin/a", "refs/heads/main", false],
])("takes %s to keep for a branch: %s, %j, %j", (_, branch, base, taken) => {
  const asked = { workspace: "w", directory: "/", branch, base };

  expect(keepBaseRpc.input.safeParse(asked).success).toBe(taken);
});
