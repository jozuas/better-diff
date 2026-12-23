import { QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import { committedOver, queryClient, reading } from "../test/committed-reads";
import { selectedCommit } from "../test/compared";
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
    queries.countsQuery(selectedCommit()).gcTime,
  ];
}

test("the diffs since the last review go soon after nothing shows them, as each change of the worktree has them read anew, and others stay as long as the app has reads stay", () => {
  const committed = committedOver(between, false, [renamed]);
  const reviewed = { tree: "aaaa", sent: 1_700_000_000_000 };
  const { queries } = queriesOf(committed);

  expect(keptFor(queriesOf({ ...committed, reviewed }).queries)).toStrictEqual([
    30_000,
    30_000,
    undefined,
  ]);
  expect(keptFor(queries)).toStrictEqual([undefined, undefined, undefined]);
  expect(queries.committedQuery("new", false, false)).not.toHaveProperty("gcTime");
  expect(queries.committedGroupQuery([renamed])).not.toHaveProperty("gcTime");
});
