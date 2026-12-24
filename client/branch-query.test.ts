import type { RpcInput } from "@getpaseo/plugin";
import { keepPreviousData } from "@tanstack/react-query";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { branchReviewRpc } from "../shared/branch-review";
import { filePath } from "../test/file-names";
import { branchQuery } from "./branch-query";

type Input = RpcInput<typeof branchReviewRpc>;

type Asked = Pick<Input, "directory" | "paths"> & { hideWhitespace: boolean };

// Reads the branch, as one that changes no files.
const branch = { base: "origin/main", files: [] };

function reading() {
  return vi
    .fn<(input: Input) => Promise<{ branch: typeof branch }>>()
    .mockResolvedValue({ branch });
}

test("how the branch changes the files comments are on is read in the directory, as the diffs are, with whitespace changes hidden or not", async () => {
  const read = reading();

  await expect(
    branchQuery("/repository", ["a.txt", "b.txt"], true, read).queryFn(),
  ).resolves.toStrictEqual(branch);
  expect(read.mock.calls).toStrictEqual([
    [{ directory: "/repository", paths: ["a.txt", "b.txt"], hideWhitespace: true }],
  ]);
});

test("it's read again only once the directory's commits or branches may have changed, stays as last read while it's read of other files, and isn't read while no comments are pending", () => {
  const query = branchQuery("/repository", ["a.txt"], false, reading());

  expect(query.queryKey.slice(0, 2)).toStrictEqual(["commits", "/repository"]);
  expect(query).toMatchObject({
    enabled: true,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  expect(branchQuery("/repository", [], false, reading()).enabled).toBe(false);
});

const asked = fc.record({
  directory: fc.constantFrom("/one", "/other"),
  paths: fc.array(fc.oneof(filePath, fc.constantFrom("a.txt", "b.txt")), { maxLength: 2 }),
  hideWhitespace: fc.boolean(),
});

function keyOf({ directory, paths, hideWhitespace }: Asked): string {
  return JSON.stringify(branchQuery(directory, paths, hideWhitespace, reading()).queryKey);
}

test("reads of the branch are told apart by their directory, their files, and whether whitespace changes are hidden, and apart from the other reads of its commits", () => {
  fc.assert(
    fc.property(asked, asked, (one, other) => {
      expect(keyOf(one) === keyOf(other)).toBe(JSON.stringify(one) === JSON.stringify(other));
    }),
  );
  expect(branchQuery("/repository", ["a.txt"], true, reading()).queryKey).toContain(
    "branch review",
  );
});
