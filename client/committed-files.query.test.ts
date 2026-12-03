import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { CommittedFile } from "../shared/comparison";
import { committedFilesQuery } from "./committed-files";
import type { Between } from "./committed-files";

type Asked = Between & { directory: string };

// What lists the files, and what it's been asked to list them between.
function listing(files: CommittedFile[] = []) {
  const asked: Asked[] = [];

  return {
    asked,
    listFiles: async (input: Asked) => {
      asked.push(input);
      await Promise.resolve();

      return { files };
    },
  };
}

const between: fc.Arbitrary<Between | undefined> = fc.option(
  fc.record({
    from: fc.option(fc.constantFrom("aaaa", "bbbb")),
    to: fc.constantFrom("aaaa", "bbbb", "cccc"),
  }),
  { nil: undefined },
);

const directory = fc.constantFrom("/one", "/other");

test("the files between two commits are listed in the directory's repository, between them", async () => {
  const files = [{ path: "new name", renamedFrom: "old name", submodule: false }];
  const { asked, listFiles } = listing(files);
  const query = committedFilesQuery("/repository", { from: null, to: "bbbb" }, listFiles);

  await expect(query.queryFn()).resolves.toBe(files);
  expect(asked).toStrictEqual([{ directory: "/repository", from: null, to: "bbbb" }]);
});

test("no files are listed, and nothing is asked, between nothing", async () => {
  const { asked, listFiles } = listing([{ path: "a", renamedFrom: null, submodule: false }]);
  const query = committedFilesQuery("/repository", undefined, listFiles);

  await expect(query.queryFn()).resolves.toStrictEqual([]);
  expect(asked).toStrictEqual([]);
});

test("the query of the files between two commits is of its directory's commits, as each that's read again only once those may have changed is, never for having been read long ago, and is the one every view that lists them has", () => {
  const { listFiles } = listing();
  const query = committedFilesQuery("/repository", { from: "aaaa", to: "bbbb" }, listFiles);

  expect(query.queryKey).toStrictEqual([
    "commits",
    "/repository",
    "committed files",
    '{"from":"aaaa","to":"bbbb"}',
  ]);
  expect(query.staleTime).toBe(Infinity);
});

// Whether the two are between the same commits, or both between nothing.
function same(one: Between | undefined, other: Between | undefined): boolean {
  return (
    JSON.stringify([one?.from, one?.to, one === undefined]) ===
    JSON.stringify([other?.from, other?.to, other === undefined])
  );
}

// Whether the two are both true.
function both(one: boolean, other: boolean): boolean {
  return [one, other].every(Boolean);
}

test("the queries of the files between commits are told apart by their directory and the commits", () => {
  const { listFiles } = listing();

  fc.assert(
    fc.property(directory, directory, between, between, (one, other, from, to) => {
      const key = JSON.stringify(committedFilesQuery(one, from, listFiles).queryKey);
      const otherKey = JSON.stringify(committedFilesQuery(other, to, listFiles).queryKey);

      expect(key === otherKey).toBe(both(one === other, same(from, to)));
    }),
  );
});
