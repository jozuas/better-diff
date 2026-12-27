import type { RpcInput } from "@getpaseo/plugin";
import { keepPreviousData } from "@tanstack/react-query";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { branchReviewRpc } from "../shared/branch-review";
import { filePath } from "../test/file-names";
import { branchOf } from "../test/merge-base";
import { branchInput, branchQuery } from "./branch-query";

type Input = RpcInput<typeof branchReviewRpc>;

type Given = Parameters<typeof branchQuery>[0];

// The branch, as read of no files.
const branch = branchOf();

function reading() {
  return vi
    .fn<(input: Input) => Promise<{ branch: typeof branch }>>()
    .mockResolvedValue({ branch });
}

const bases = { "refs/heads/work": "refs/heads/next" };

const pullRequest = {
  number: 1,
  branch: "work",
  base: "main",
  repository: "owner/name",
  host: "github.com",
  isGitHub: true,
};

const given: Given = {
  directory: "/repository",
  hideWhitespace: false,
  bases,
  pullRequest,
  pullAt: { commits: { head: "aaaa1111", base: "bbbb2222" }, isMerged: true },
};

test("how the branch changes the files comments are on is read in the directory, against the default base by the bases kept and the pull request, and where that is on GitHub, as a comparison is, and as the diffs are, with whitespace changes hidden or not", async () => {
  const read = reading();

  await expect(
    branchQuery({ ...given, hideWhitespace: true }, ["a.txt", "b.txt"], read).queryFn(),
  ).resolves.toStrictEqual(branch);
  expect(read.mock.calls).toStrictEqual([
    [
      {
        directory: "/repository",
        paths: ["a.txt", "b.txt"],
        hideWhitespace: true,
        bases,
        pullRequest,
        pullCommits: { head: "aaaa1111", base: "bbbb2222" },
      },
    ],
  ]);
  expect(branchInput({ ...given, pullRequest: undefined, pullAt: undefined }, [])).toMatchObject({
    pullRequest: null,
    pullCommits: null,
  });
});

test("it's read again only once the directory's commits or branches may have changed, stays as last read while it's read of other files, and is read while no comments are pending, for where the branch left its base, but not before the pull request has been asked for", () => {
  const query = branchQuery(given, ["a.txt"], reading());

  expect(query.queryKey.slice(0, 2)).toStrictEqual(["commits", "/repository"]);
  expect(query).toMatchObject({
    enabled: true,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  expect(branchQuery({ ...given, pullRequest: null }, ["a.txt"], reading()).enabled).toBe(true);
  expect(branchQuery({ ...given, pullRequest: undefined }, ["a.txt"], reading()).enabled).toBe(
    false,
  );
  expect(branchQuery(given, [], reading()).enabled).toBe(true);
});

const asked = fc.record({
  directory: fc.constantFrom("/one", "/other"),
  paths: fc.array(fc.oneof(filePath, fc.constantFrom("a.txt", "b.txt")), { maxLength: 2 }),
  hideWhitespace: fc.boolean(),
  bases: fc.constantFrom({}, bases),
  pullRequest: fc.constantFrom(null, pullRequest),
  pullAt: fc.constantFrom(undefined, given.pullAt),
});

type Asked = Given & { paths: readonly string[] };

function keyOf({ paths, ...by }: Asked): string {
  return JSON.stringify(branchQuery(by, paths, reading()).queryKey);
}

test("reads of the branch are told apart by their directory, their files, what the default base is worked out by, and whether whitespace changes are hidden, and apart from the other reads of its commits", () => {
  fc.assert(
    fc.property(asked, asked, (one, other) => {
      expect(keyOf(one) === keyOf(other)).toBe(JSON.stringify(one) === JSON.stringify(other));
    }),
  );
  expect(branchQuery(given, ["a.txt"], reading()).queryKey).toContain("branch review");
});
