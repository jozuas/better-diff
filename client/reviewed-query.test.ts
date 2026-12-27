import { QueryClient, skipToken } from "@tanstack/react-query";
import { expect, test } from "vitest";

import type { Mark } from "../shared/review";
import { reviewSent, sinceSent } from "../test/compared";
import { reviewsKey } from "./review-starts";
import type { ReviewMade } from "./review-starts";
import { markedReadOf, reviewedQuery, sinceOf } from "./reviewed-query";

const posted: ReviewMade = {
  how: "approved",
  at: 1_600_000_000_000,
  start: { review: "PRR_1", commit: "5555eeee", base: "2222bbbb", head: "3333cccc" },
};

const baseMoved: ReviewMade = {
  ...posted,
  start: { review: "PRR_1", commit: "5555eeee", base: "4444bbbb", head: "3333cccc" },
};

const reviews = [reviewSent, posted];
const mark: Mark = { path: "a", version: "100644 1111", kept: "7777aaaa" };
const since = { start: 0, kept: "7777aaaa", from: "1111eeee", now: "8888bbbb" };
const marked = { worktree: ["a"], index: [], head: [] };

test("what's been reviewed is read by the reviews and the files marked, and is of those reviews", async () => {
  const asked: unknown[] = [];

  const query = reviewedQuery("repo", { reviews, marks: [mark] }, async (input) => {
    asked.push(input);

    const read = await Promise.resolve({ since, marked });

    return read;
  });

  await expect(new QueryClient().fetchQuery(query)).resolves.toStrictEqual({
    since,
    marked,
    reviews: reviewsKey(reviews),
    asked: ["a"],
  });
  expect(asked).toStrictEqual([
    { directory: "repo", starts: [reviewSent.start, posted.start], marks: [mark] },
  ]);
});

async function readNothing(): Promise<{ since: null; marked: typeof marked }> {
  const answer = await Promise.resolve({ since: null, marked });

  return answer;
}

test.each([
  ["with files marked, though there's no review", { reviews: [], marks: [mark] }, true],
  ["with a review, though no file is marked", { reviews, marks: [] }, true],
  ["with neither", { reviews: [], marks: [] }, false],
  ["until it's known whether there's a review", { reviews: undefined, marks: [] }, false],
])("it's read %s: %#", (_, of, reads) => {
  const query = reviewedQuery("repo", of, readNothing);

  expect(query.queryFn !== skipToken).toBe(reads);
});

test("what's been reviewed is told apart by the directory, the reviews, where they go from and the files marked", () => {
  const keys = [
    reviewedQuery("repo", { reviews, marks: [mark] }, readNothing),
    reviewedQuery("other", { reviews, marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews: [], marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews: [posted], marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews: [{ ...reviewSent, at: 1 }], marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews: [reviewSent], marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews: [baseMoved], marks: [mark] }, readNothing),
    reviewedQuery("repo", { reviews, marks: [] }, readNothing),
    reviewedQuery("repo", { reviews, marks: [{ ...mark, version: "none" }] }, readNothing),
  ].map(({ queryKey }) => JSON.stringify(queryKey));

  expect(new Set(keys).size).toBe(keys.length);
  expect(keys[0]).toContain('"reviewed"');
  expect(
    reviewedQuery("repo", { reviews: [...reviews], marks: [{ ...mark }] }, readNothing).queryKey,
  ).toStrictEqual(reviewedQuery("repo", { reviews, marks: [mark] }, readNothing).queryKey);
});

const data = { since, marked, reviews: reviewsKey(reviews), asked: ["a", "b"] };

test("the changes since the last review are those read by the reviews there are", () => {
  expect(sinceOf(reviews, data, null).data).toStrictEqual(sinceSent);
  expect(sinceOf([posted], data, null)).toStrictEqual({
    isPending: true,
    data: undefined,
    error: null,
  });
  expect(sinceOf(reviews, [data][1], null).isPending).toBe(true);
  expect(sinceOf([reviews][1], [data][1], null).isPending).toBe(true);
  expect(sinceOf([], { ...data, since: null, reviews: reviewsKey([]) }, null).data).toBeNull();
});

test("the files marked are the latest once they're read of the marks as they are, beside what's kept of the review", () => {
  expect(markedReadOf(data, false)).toStrictEqual({
    marked,
    asked: ["a", "b"],
    latest: true,
    kept: "7777aaaa",
  });
  expect(markedReadOf({ ...data, since: null }, true)).toStrictEqual({
    marked,
    asked: ["a", "b"],
    latest: false,
    kept: undefined,
  });
  expect(markedReadOf([data][1], false)).toStrictEqual({
    marked: undefined,
    asked: [],
    latest: false,
    kept: undefined,
  });
});
