import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { expect, test } from "vitest";

import { postedIn, startedAttempt } from "../shared/attempts-kept";
import { keepingReplies } from "../shared/kept-replies";
import { keeping } from "../shared/kept-review";
import type { postReviewRpc, settlePostingRpc } from "../shared/posting";
import { noReview } from "../shared/review";
import { comment } from "../test/answered-view";
import { replyOf } from "../test/replies";
import { reviewHost } from "../test/review-host";
import type { ReviewHost } from "../test/review-host";
import { inTurn } from "../test/review-writes";
import { hashOf } from "./attempt-contents";
import { postingOn, resolvingIn } from "./attempts";
import type { Started } from "./attempts";
import type { GitHubReviews } from "./github-reviews";
import { postings } from "./posting";
import { inTurns } from "./workspace-metadata";

const prefix = "better-diff.posting.";

const pullRequest = { host: "github.com", repository: "ada/app", number: 1 };

const nothing = { comments: [], replies: [], message: null };

const said = { kept: "", sent: "" };

function startedAt(at: number): Started {
  return {
    ...nothing,
    state: "started",
    at,
    pullRequest,
    commit: "a".repeat(40),
    verdict: "COMMENT",
    last: null,
    review: null,
    message: said,
  };
}

// The attempts the workspace keeps, by their IDs, in order.
function keptOn(host: ReviewHost): string[] {
  return Object.keys(host.metadata("w") ?? {})
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .toSorted();
}

test("a workspace keeps the last attempt that posted something, and the latest 15 of those before it, beside any that isn't over", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());
  const names = "abcdefghijklmnopqr".split("");

  host.add("w");
  await on.keep("started", startedAt(0));
  await inTurn(names, async (name) => {
    await on.clear(name, startedAt(names.indexOf(name) + 1), nothing);
  });

  expect(keptOn(host)).toStrictEqual([...names.slice(-16), "started"]);

  await on.clear("early", startedAt(0), nothing);

  expect(keptOn(host)).toStrictEqual([...names.slice(-15), "early", "started"].toSorted());
});

function unasked(): never {
  throw new Error("Nothing else is asked.");
}

// GitHub, as it has no reviews of the viewer's.
const reviews: GitHubReviews = {
  mine: async () => {
    const mine = await Promise.resolve({ kind: "read" as const, reviews: [] });

    return mine;
  },
  read: unasked,
  create: unasked,
  reply: unasked,
  submit: unasked,
  remove: unasked,
};

type Settled = RpcOutput<typeof settlePostingRpc>;

const onBranch = { ...pullRequest, branch: "a", base: "b", isGitHub: true };

function postingsAt(now: number): ReturnType<typeof postings> {
  return postings(inTurns(), {
    reviewsOf: () => reviews,
    placesOf: unasked,
    keepPostedFrom: unasked,
    resolve: unasked,
    now: () => now,
  });
}

// Settles what's left on the host at the time, where GitHub has no reviews of the viewer's, and says what
// came of the attempt.
async function settled(host: ReviewHost, now: number, attempt: string | null): Promise<Settled> {
  const { settle } = postingsAt(now);
  const came = await settle({ workspace: "w", pullRequest: onBranch, attempt }, host);

  return came;
}

const isLeft: Settled = { isSettled: false, attempt: "one" };

function isSettled(came: Extract<Settled, { isSettled: true }>["came"]): Settled {
  return { isSettled: true, came };
}

test.each<[string, number, string | null, Settled, string[]]>([
  ["isn't settled while GitHub can still make it", 119_999, null, isLeft, ["one"]],
  ["isn't while it can, though it's asked about", 119_999, "one", isLeft, ["one"]],
  ["is settled once it can't, and known all the same", 120_000, null, isSettled(null), ["one"]],
  ["posted nothing once it can't", 120_000, "one", isSettled({ kind: "nothing" }), ["one"]],
  ["is known for a day", 86_400_000, null, isSettled(null), ["one"]],
  ["is forgotten after that", 86_400_001, null, isSettled({ kind: "nothing" }), []],
])("an attempt whose review isn't on GitHub %s", async (_, now, attempt, answer, kept) => {
  const host = reviewHost();

  host.add("w");
  await postingOn(host.paseo, "w", inTurns()).keep("one", startedAt(0));

  await expect(settled(host, now, attempt)).resolves.toStrictEqual(answer);
  expect(keptOn(host)).toStrictEqual(kept);
});

test("what came of the first attempt left is said once it's over, though a later one's still kept", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());

  host.add("w");
  await on.keep("one", startedAt(0));
  await on.keep("two", startedAt(1));

  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(
    isSettled({ kind: "nothing" }),
  );
  expect(keptOn(host)).toStrictEqual(["two"]);
});

test("an attempt that an earlier version of the plugin started is read as one that comments", async () => {
  const host = reviewHost();
  const { verdict: _verdict, ...earlier } = startedAt(1);

  host.add("w");
  await host.paseo.workspaces.ref("w").setMetadata({ [`${prefix}earlier`]: earlier });

  const { attempts } = await postingOn(host.paseo, "w", inTurns()).read();

  expect(attempts.get("earlier")).toStrictEqual(startedAt(1));
});

test("what came of an attempt is what it posted, and isn't said where an earlier version of the plugin kept it", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());
  const { verdict: _verdict, ...earlier } = startedAt(1);

  host.add("w");
  await host.paseo.workspaces.ref("w").setMetadata({
    [`${prefix}earlier`]: { state: "posted", at: 0, items: [], message: null },
    [`${prefix}started`]: earlier,
  });
  await on.clear(
    "one",
    { ...startedAt(0), verdict: "APPROVE" },
    { comments: [said, said], replies: [said], message: { kept: "", sent: "Hm" } },
  );

  await expect(settled(host, 120_001, "one")).resolves.toStrictEqual(
    isSettled({
      kind: "posted",
      verdict: "APPROVE",
      comments: 2,
      replies: 1,
      hasMessage: true,
      resolved: 0,
      unresolved: [],
    }),
  );
  await expect(settled(host, 120_001, "earlier")).resolves.toStrictEqual(isSettled(null));
});

test("what an earlier version of the plugin kept that an attempt posted resolved no thread", async () => {
  const host = reviewHost();
  const summary = { verdict: "COMMENT", comments: 0, replies: 2, hasMessage: false } as const;

  host.add("w", {
    [`${prefix}one`]: { state: "posted", at: 0, items: [], message: null, summary },
  });

  await expect(settled(host, 1, "one")).resolves.toStrictEqual(
    isSettled({ kind: "posted", ...summary, resolved: 0, unresolved: [] }),
  );
  await expect(settled(host, 1, null)).resolves.toStrictEqual(isSettled(null));
});

test("an attempt that posted replies has threads left to resolve only where one of them was to", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());
  const resolves = { thread: "t1", seen: ["c1"] };

  host.add("w");
  await on.clear("none", startedAt(0), { ...nothing, replies: [said] });
  await on.clear("one", startedAt(1), { ...nothing, replies: [said, { ...said, resolves }] });

  const { attempts } = await on.read();

  expect(resolvingIn(attempts)).toMatchObject([
    ["one", { resolves: { host: "github.com", threads: [resolves] } }],
  ]);
});

test("what's posted is known by its IDs once it no longer pends, but not what's been edited since it was, and stays so once its threads are resolved", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());
  const resolves = { thread: "t1", seen: ["c1"] };
  const other = { ...comment, id: 3 };
  const replies = [replyOf({ id: 5 }), replyOf({ id: 6 })];
  const edited = { ...comment, body: "Hm" };

  const done = {
    ...nothing,
    comments: [
      { ...said, kept: hashOf(comment) },
      { ...said, kept: hashOf(other) },
    ],
    replies: [{ ...said, kept: hashOf(replyOf({ id: 6 })), resolves }],
  };

  host.add("w", {
    ...keeping({ review: { ...noReview, comments: [edited, other] }, taken: [] }),
    ...keepingReplies({ replies, taken: [] }),
  });

  const kept = await on.clear("one", startedAt(0), done);

  expect([...postedIn(host.metadata("w"))]).toStrictEqual([3, 6]);

  await on.resolved("one", kept, { resolved: 1, unresolved: [] });

  expect([...postedIn(host.metadata("w"))]).toStrictEqual([3, 6]);

  await on.keep("two", startedAt(1));
  await host.paseo.workspaces.ref("w").setMetadata({
    [`${prefix}earlier`]: { state: "posted", at: 0, items: [], message: null },
  });

  expect([...postedIn(host.metadata("w"))]).toStrictEqual([3, 6]);
  expect(postedIn({}).size).toBe(0);
});

// A review with nothing in it, which isn't posted.
const empty: RpcInput<typeof postReviewRpc> = {
  directory: "/w",
  head: "a".repeat(40),
  base: "b".repeat(40),
  reviewBase: null,
  hideWhitespace: false,
  workspace: "w",
  pullRequest: onBranch,
  attempt: "one",
  comments: [],
  replies: [],
  message: "",
  verdict: "COMMENT",
};

test("that a review's being posted is said at once, and which attempt that is, to whoever asks of its workspace, until it's over", async () => {
  const host = reviewHost();
  const { post, settle } = postingsAt(0);
  const ask = { workspace: "w", pullRequest: onBranch, attempt: null };

  host.add("w");
  host.add("other");

  await expect(
    Promise.all([
      post(empty, host),
      settle(ask, host),
      settle({ ...ask, workspace: "other" }, host),
    ]),
  ).resolves.toStrictEqual([
    { kind: "stopped", why: "edited", url: null },
    { isSettled: false, attempt: "one", why: { kind: "posting" } },
    isSettled(null),
  ]);
  await expect(settle(ask, host)).resolves.toStrictEqual(isSettled(null));
});

test("a review isn't being posted once that has failed, as where the host didn't have its workspace", async () => {
  const host = reviewHost();
  const { post, settle } = postingsAt(0);

  await expect(post(empty, host)).rejects.toThrow("w");
  host.add("w");

  await expect(
    settle({ workspace: "w", pullRequest: onBranch, attempt: null }, host),
  ).resolves.toStrictEqual(isSettled(null));
});

test("the attempt that's started is read from what the workspace keeps, until it's over", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());

  function startedNow(): string | null {
    return startedAttempt(host.metadata("w"));
  }

  host.add("w", { "another.posting.one": { state: "started" } });
  expect(startedNow()).toBeNull();

  await on.clear("before", startedAt(0), nothing);
  await on.keep("one", startedAt(1));
  expect(startedNow()).toBe("one");

  await on.clear("one", startedAt(1), nothing);
  expect(startedNow()).toBeNull();
});
