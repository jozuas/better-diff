import { QueryClient, skipToken } from "@tanstack/react-query";
import { expect, test } from "vitest";

import type { Mark } from "../shared/review";
import { markedReadOf, reviewedQuery, sinceOf } from "./reviewed-query";

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };
const mark: Mark = { path: "a", version: "100644 1111", kept: "7777aaaa" };
const since = { from: "1111eeee", now: "8888bbbb" };
const marked = { worktree: ["a"], index: [], head: [] };

test("what's been reviewed is read of the worktree reviewed and the files marked, and is of that worktree", async () => {
  const asked: unknown[] = [];

  const query = reviewedQuery("repo", { reviewed, marks: [mark] }, async (input) => {
    asked.push(input);

    const read = await Promise.resolve({ since, marked });

    return read;
  });

  await expect(new QueryClient().fetchQuery(query)).resolves.toStrictEqual({
    since,
    marked,
    kept: "7777aaaa",
  });
  expect(asked).toStrictEqual([{ directory: "repo", kept: "7777aaaa", marks: [mark] }]);
});

async function readNothing(): Promise<{ since: null; marked: typeof marked }> {
  const answer = await Promise.resolve({ since: null, marked });

  return answer;
}

test.each([
  ["with files marked, though no worktree is reviewed", { reviewed: "none", marks: [mark] }, true],
  ["with a worktree reviewed, though no file is marked", { reviewed, marks: [] }, true],
  ["with neither", { reviewed: "none", marks: [] }, false],
  ["until it's known whether a worktree was", { reviewed: undefined, marks: [] }, false],
] as const)("it's read %s: %#", (_, of, reads) => {
  const query = reviewedQuery("repo", { ...of, marks: [...of.marks] }, readNothing);

  expect(query.queryFn !== skipToken).toBe(reads);
});

test("what's been reviewed is told apart by the directory, the worktree reviewed and the files marked", () => {
  const keys = [
    reviewedQuery("repo", { reviewed, marks: [mark] }, readNothing),
    reviewedQuery("other", { reviewed, marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviewed: "none", marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviewed, marks: [] }, readNothing),
    reviewedQuery("repo", { reviewed, marks: [{ ...mark, version: "none" }] }, readNothing),
  ].map(({ queryKey }) => JSON.stringify(queryKey));

  expect(new Set(keys).size).toBe(keys.length);
  expect(keys[0]).toContain('"reviewed"');
  expect(
    reviewedQuery("repo", { reviewed, marks: [{ ...mark }] }, readNothing).queryKey,
  ).toStrictEqual(
    reviewedQuery("repo", { reviewed: { ...reviewed, sent: 1 }, marks: [mark] }, readNothing)
      .queryKey,
  );
});

const data = { since, marked, kept: "7777aaaa" };

test("the changes since the last review are those read of the worktree reviewed", () => {
  expect(sinceOf(reviewed, data, null).data).toStrictEqual({ reviewed, ...since });
  expect(sinceOf({ ...reviewed, tree: "9999cccc" }, data, null)).toStrictEqual({
    isPending: true,
    data: undefined,
    error: null,
  });
  expect(sinceOf(reviewed, [data][1], null).isPending).toBe(true);
  expect(sinceOf("none", { ...data, since: null, kept: undefined }, null).data).toBeNull();
});

test("the files marked are the latest once they're read of the marks as they are", () => {
  expect(markedReadOf(data, false)).toStrictEqual({ marked, latest: true });
  expect(markedReadOf(data, true)).toStrictEqual({ marked, latest: false });
  expect(markedReadOf([data][1], false)).toStrictEqual({ marked: undefined, latest: false });
});
