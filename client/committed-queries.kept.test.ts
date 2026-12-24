import { QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import { committedOver, queryClient, reading } from "../test/committed-reads";
import { committedQueries } from "./committed-queries";

const where = { directory: "/repository", hideWhitespace: true };
const between = { from: "aaaa", to: "bbbb" };
const renamed = { path: "new", renamedFrom: "old", submodule: false };

// The queries of the committed files, with the client that reads them.
function queriesOf(committed: ReturnType<typeof committedOver>, client = queryClient()) {
  return { client, queries: committedQueries(where, committed, client, reading().read) };
}

test.each([true, false])(
  "every line of a committed file last read stays shown while it's read between other commits, and not in place of its diff alone, whether it can be commented on (%s) or not",
  async (commentable) => {
    const { client, queries } = queriesOf(committedOver(between, commentable, [renamed]));

    const { queries: moved } = queriesOf(
      committedOver({ from: "aaaa", to: "cccc" }, commentable, [renamed]),
      client,
    );

    const shown = new QueryObserver(client, queries.committedQuery("new", false, true));
    const stop = shown.subscribe(() => {});

    await vi.waitFor(() => {
      expect(shown.getCurrentResult().data).toBeDefined();
    });

    const { data } = shown.getCurrentResult();

    shown.setOptions(moved.committedQuery("new", false, true));

    expect(shown.getCurrentResult()).toMatchObject({ data, isPlaceholderData: true });

    shown.setOptions(moved.committedQuery("old", false, true));

    expect(shown.getCurrentResult().data).toBeUndefined();

    stop();
  },
);

// How long the queries' reads of a file's diff and of several stay once nothing shows them, and
// that of a commit's counts.
function keptFor(queries: ReturnType<typeof committedQueries>) {
  return [
    queries.committedQuery("new", false, false).gcTime,
    queries.committedGroupQuery([renamed]).gcTime,
    queries.countsQuery({ from: "9f8e", to: "a1b2" }).gcTime,
  ];
}

// The committed files changed since a review, whose diffs go from the worktree reviewed.
const reviewed = { tree: "aaaa", sent: 1_700_000_000_000 };
const sinceReview = { ...committedOver(between, false, [renamed]), reviewed };

test("the diffs since the last review are read with how the review numbers the lines of the worktree reviewed, at the paths its files had, in HEAD, and in the merge base, once that's known, as which they're read anew", async () => {
  const client = queryClient();
  const { read, asked } = reading();
  const without = committedQueries(where, sinceReview, client, read);
  const queries = committedQueries(where, sinceReview, client, read, "cccc");
  const numberedAs = { directory: "/repository", to: "aaaa", paths: ["old"], hideWhitespace: true };

  await client.fetchQuery(without.committedQuery("new", false, false));
  await client.fetchQuery(queries.committedQuery("new", false, false));
  await client.fetchQuery(queries.committedGroupQuery([renamed]));

  expect(asked.numbering).toStrictEqual([
    numberedAs,
    { ...numberedAs, base: "cccc" },
    { ...numberedAs, base: "cccc" },
  ]);
  expect(asked.diff).toHaveLength(1);
});

test("the diffs since the last review go soon after nothing shows them, as each change of the worktree has them read anew, and others stay as long as the app has reads stay", () => {
  const { queries } = queriesOf(committedOver(between, false, [renamed]));

  expect(keptFor(queriesOf(sinceReview).queries)).toStrictEqual([30_000, 30_000, undefined]);
  expect(keptFor(queries)).toStrictEqual([undefined, undefined, undefined]);
  expect(queries.committedQuery("new", false, false)).not.toHaveProperty("gcTime");
  expect(queries.committedGroupQuery([renamed])).not.toHaveProperty("gcTime");
});
