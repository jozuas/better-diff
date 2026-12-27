import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import { keeping } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import type { LastReviews } from "../shared/last-reviewed";
import { noReview } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import {
  changesOn,
  keptBy,
  lastReviewOf,
  lastReviewQuery,
  lastSent,
  toldLast,
} from "./last-review";

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };
const other = { tree: "9999cccc", sent: 1_700_000_001_000 };
const branch = "refs/heads/fix-login";
const elsewhere = "refs/heads/typo";

const sent: Metadata = keeping({
  review: { ...noReview, reviewedOn: { [branch]: reviewed, [elsewhere]: other } },
  taken: [],
});

function lastOf(kept: LastReviews): number {
  return lastSent(keeping({ review: { ...noReview, ...kept }, taken: [] }));
}

test("a review was last sent to an agent as the latest was from any branch, or from none, but for threads", () => {
  const threads = { ...reviewed, sent: 1_700_000_009_000, of: "threads" } as const;
  const { metadata: unknown } = { metadata: undefined };

  expect([
    lastSent(sent),
    lastOf({ reviewed: other, reviewedOn: { [branch]: reviewed, [elsewhere]: threads } }),
    lastOf({ reviewed: threads }),
    lastOf({}),
    lastSent(unknown),
  ]).toStrictEqual([other.sent, other.sent, 0, 0, 0]);
});

test.each([
  ["the worktree it has reviewed", { metadata: sent }, reviewed],
  ["none, where it has none", { metadata: {} }, "none"],
  ["none, where it keeps nothing for plugins", {}, "none"],
  ["none, where it no longer has the workspace", null, "none"],
] as const)(
  "with none told of, the last review is as the host has the workspace: %s",
  async (_, workspace, answer) => {
    const query = lastReviewQuery("w", branch, "none", async () => {
      const now = await Promise.resolve(workspace);

      return now;
    });

    await expect(new QueryClient().fetchQuery(query)).resolves.toStrictEqual(answer);
  },
);

test("the host is asked for the last review again each time none is told of, but not while one is, nor until it's known", async () => {
  const refresh = vi.fn<() => Promise<{ metadata: Metadata }>>();

  refresh.mockResolvedValueOnce({ metadata: sent }).mockResolvedValue({ metadata: {} });

  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const observer = new QueryObserver(client, lastReviewQuery("w", branch, undefined, refresh));
  const stop = observer.subscribe(vi.fn<() => void>());

  expect(refresh).toHaveBeenCalledTimes(0);

  observer.setOptions(lastReviewQuery("w", branch, "none", refresh));
  await vi.waitFor(() => {
    expect(observer.getCurrentResult().data).toStrictEqual(reviewed);
  });
  observer.setOptions(lastReviewQuery("w", branch, reviewed, refresh));

  expect(refresh).toHaveBeenCalledTimes(1);

  observer.setOptions(lastReviewQuery("w", branch, "none", refresh));

  expect(lastReviewOf("none", observer.getCurrentResult())).toBeUndefined();

  await vi.waitFor(() => {
    expect(observer.getCurrentResult().data).toBe("none");
  });

  expect(refresh).toHaveBeenCalledTimes(2);

  stop();
});

test("the last review is asked for under its own name, of each branch of each workspace on its own", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });

  const answers = await Promise.all(
    (
      [
        ["w", branch, sent],
        ["w", elsewhere, sent],
        ["w", null, sent],
        ["v", branch, {}],
      ] as const
    ).map(async ([workspace, on, metadata]) => {
      const { queryKey, queryFn } = lastReviewQuery(
        workspace,
        on,
        "none",
        vi.fn<() => Promise<{ metadata: Metadata }>>().mockResolvedValue({ metadata }),
      );

      expect(queryKey[0]).toBe("last review");

      const answer = await client.fetchQuery({ queryKey, queryFn });

      return answer;
    }),
  );

  expect(answers).toStrictEqual([reviewed, other, "none", "none"]);
});

const answered = { data: other, error: null, isFetching: false };
const failed = new Error("The host is offline.");

test.each([
  ["what's told, once one is, whatever the host answered", reviewed, answered, reviewed],
  ["what's told, while the host's asked", reviewed, { ...answered, isFetching: true }, reviewed],
  ["unknown, until anything's told of the workspace", undefined, answered, undefined],
  ["what the host answers, with none told of", "none", answered, other],
  ["none, once the host answers that it has none", "none", { ...answered, data: "none" }, "none"],
  ["unknown, until the host answers", "none", { ...answered, isFetching: true }, undefined],
  ["none, where the host can't be asked", "none", { ...answered, error: failed }, "none"],
] as const)("the last review is %s", (_, told, asked, last) => {
  expect(lastReviewOf(told, asked)).toStrictEqual(last);
});

test("the last review told of is that on the branch checked out, once both are known, and on none while none is", () => {
  const { nothing } = { nothing: undefined };
  const told: LastReviews = { reviewedOn: { [branch]: reviewed, [elsewhere]: other } };

  expect([
    toldLast(told, branch),
    toldLast(told, elsewhere),
    toldLast(told, null),
    toldLast({ reviewed }, null),
    toldLast(told, nothing),
    toldLast(nothing, branch),
  ]).toStrictEqual([reviewed, other, "none", reviewed, undefined, undefined]);
});

test("what's sent is said to be from the branch checked out, if one is, and whatever else changes the review isn't", () => {
  const onChange = vi.fn<(...changes: ReviewChange[]) => void>();
  const sending: ReviewChange = { kind: "sent", comments: [], reviewed };
  const typed: ReviewChange = { kind: "message", text: "" };

  changesOn(branch, onChange)(sending, typed);
  changesOn(null, onChange)(sending, typed);

  expect(onChange.mock.calls).toStrictEqual([
    [{ ...sending, branch }, typed],
    [sending, typed],
  ]);
});

test("the worktree reviewed that's kept without a branch is to be kept by the one checked out, if one is", () => {
  const { nothing } = { nothing: undefined };

  expect([
    keptBy({ reviewed, reviewedOn: { [branch]: other } }, branch),
    keptBy({ reviewed }, null),
    keptBy({ reviewedOn: { [elsewhere]: other } }, branch),
    keptBy(nothing, branch),
  ]).toStrictEqual([{ kind: "branch", branch }, undefined, undefined, undefined]);
});
