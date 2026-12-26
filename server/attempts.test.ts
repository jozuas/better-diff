import { expect, test } from "vitest";

import { reviewHost } from "../test/review-host";
import type { ReviewHost } from "../test/review-host";
import { inTurn } from "../test/review-writes";
import { postingOn } from "./attempts";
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

test.each([
  ["isn't settled while GitHub can still make it", 119_999, false, ["one"]],
  ["is settled once it can't, and known all the same", 120_000, true, ["one"]],
  ["is known for a day", 86_400_000, true, ["one"]],
  ["is forgotten after that", 86_400_001, true, []],
])("an attempt whose review isn't on GitHub %s", async (_, now, isSettled, kept) => {
  const host = reviewHost();

  host.add("w");
  await postingOn(host.paseo, "w", inTurns()).keep("one", startedAt(0));

  const { settle } = postings(inTurns(), {
    reviewsOf: () => reviews,
    placesOf: unasked,
    newId: unasked,
    now: () => now,
  });

  await expect(
    settle(
      { workspace: "w", pullRequest: { ...pullRequest, branch: "a", base: "b", isGitHub: true } },
      host,
    ),
  ).resolves.toStrictEqual({ isSettled });
  expect(keptOn(host)).toStrictEqual(kept);
});
