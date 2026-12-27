import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { host } from "../test/github";
import { commentOn, isSo, newId, withPending } from "../test/pending-review";
import type { Reviewing } from "../test/pending-review";
import { replyOf } from "../test/replies";
import { timeout } from "../test/repository";

const both = { comments: [commentOn({ side: "new", line: 5 })], message: "Hm" };

const nothing = { comments: [], replies: [], message: "" };

// What's posted of both, once.
const once = [{ state: "COMMENTED", body: "Hm", comments: [{ body: "Why?" }] }];

type Failing = Parameters<Reviewing["github"]["fail"]>[0];

const start = "addPullRequestReview";
const reply = "addPullRequestReviewThreadReply";
const submit = "submitPullRequestReview";
const remove = "deletePullRequestReview";

// What fails of what's asked, one after another, and whether GitHub did it, but for deleting a review
// it did submit, which is never asked.
const failures = fc
  .tuple(
    fc.constantFrom([start], [reply], [submit], [submit, remove], [reply, remove]),
    fc.boolean(),
  )
  .filter(([[first, next], isDone]) => !(isDone && first === submit && next === remove));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Has it be so long after that GitHub can't make a review it was asked for any more, nor another server
// be posting one still.
function wait(): void {
  vi.setSystemTime(Date.now() + 120_000);
}

test(
  "a review's posted once, and pends until then, and whether it was is said, though GitHub fails to say whether it did what it was asked, and whether it did or not",
  async () => {
    await withPending(async ({ github, url, keep, pending, posted, postAll, settle }) => {
      await fc.assert(
        fc.asyncProperty(
          failures,
          fc.constantFrom<Failing["answer"][]>("drop", { body: '{"data":{}}' }),
          async ([failing, isDone], answer) => {
            github.clear(url);

            const { threads } = github.review(url, {
              author: "bob",
              threads: [{ path: "a.txt", line: 5, body: "Why?" }],
            });

            keep({
              comments: [commentOn({ side: "new", line: 5 })],
              replies: [replyOf({ id: newId(), thread: String(threads[0]) })],
              message: "Hm",
            });

            for (const of of failing) {
              github.fail({ of, isDone, answer });
            }

            const first = await postAll();

            expect(isSo(first, posted())).toBe(true);

            wait();
            await settle();
            await postAll();

            expect(posted()).toMatchObject([
              {
                state: "COMMENTED",
                body: "Hm",
                comments: [{ isReply: true, body: "Done." }, { body: "Why?" }],
              },
            ]);
            expect(pending()).toStrictEqual(nothing);
          },
        ),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

test(
  "a review GitHub gave no answer to, and hasn't made, isn't settled until it can't make it any more",
  async () => {
    await withPending(async ({ github, keep, posted, input, post, postAll, cameOf }) => {
      keep(both);
      github.fail({ of: start, answer: "drop" });

      const unsettled = { kind: "stopped", why: "unsettled", url: null };
      const given = await input();
      const isLeft = { isSettled: false, attempt: given.attempt };

      await expect(post(given)).resolves.toStrictEqual(unsettled);
      await expect(Promise.all([postAll(), cameOf(null)])).resolves.toStrictEqual([
        unsettled,
        isLeft,
      ]);

      wait();

      await expect(cameOf(given.attempt)).resolves.toStrictEqual({
        isSettled: true,
        came: { kind: "nothing" },
        attempt: given.attempt,
        pullRequest: { host, repository: "ada/app", number: 1 },
      });
      await expect(postAll()).resolves.toMatchObject({ kind: "posted" });
      expect(posted()).toMatchObject(once);
    });
  },
  timeout,
);

test(
  "a review that another copy of the plugin can be posting still is left alone, and deleted once it can't",
  async () => {
    await withPending(async ({ github, keep, posted, pending, input, postAll, another }) => {
      keep(both);
      // The review stays there.
      github.fail({ of: submit, answer: "drop" });
      github.fail({ of: remove, answer: "drop" });
      await postAll();

      const { settle, post } = another();

      await expect(Promise.all([settle(), post(await input())])).resolves.toStrictEqual([
        false,
        { kind: "stopped", why: "unsettled", url: null },
      ]);
      expect(posted()).toMatchObject([{ state: "PENDING" }]);

      wait();

      await expect(settle()).resolves.toBe(true);
      expect(posted()).toStrictEqual([]);
      expect(pending()).toMatchObject(both);
    });
  },
  timeout,
);

test(
  "a review that's posted, though its answer's lost, no longer pends once it's settled, which says what was posted",
  async () => {
    await withPending(async ({ github, workspace, keep, posted, pending, postAll, cameOf }) => {
      keep(both);
      // As it's submitted, the host stops keeping anything.
      github.before(7, () => {
        workspace.fail(true);
      });

      await expect(postAll({ verdict: "APPROVE" })).rejects.toThrow("The host can't keep it.");

      workspace.fail(false);

      await expect(cameOf(null)).resolves.toMatchObject({
        isSettled: true,
        came: {
          kind: "posted",
          verdict: "APPROVE",
          comments: 1,
          replies: 0,
          hasMessage: true,
          resolved: 0,
          unresolved: [],
        },
        pullRequest: { host, repository: "ada/app", number: 1 },
      });
      expect(posted()).toMatchObject([{ ...once[0], state: "APPROVED" }]);
      expect(pending()).toStrictEqual(nothing);
    });
  },
  timeout,
);

test.each<[string, (reviewing: Reviewing, isIt: boolean) => void]>([
  [
    "the host keeps nothing",
    ({ workspace }, isIt) => {
      workspace.fail(isIt);
    },
  ],
  [
    "the host doesn't say that it kept it",
    ({ workspace }, isIt) => {
      workspace.lose(isIt);
    },
  ],
])(
  "nothing's asked of GitHub but what's there, where %s",
  async (_, happen) => {
    await withPending(async (reviewing) => {
      const { github, keep, posted, postAll, settle } = reviewing;

      keep(both);
      happen(reviewing, true);

      await expect(postAll()).rejects.toThrow("The host");
      expect(github.asked().flatMap(({ fields }) => fields)).not.toContain(start);

      happen(reviewing, false);
      wait();

      await expect(settle()).resolves.toBe(true);
      await expect(postAll()).resolves.toMatchObject({ kind: "posted" });
      expect(posted()).toMatchObject(once);
    });
  },
  timeout,
);

test(
  "a review the viewer has pending on GitHub, started there, stays as it is, and nothing's posted, with where it is",
  async () => {
    await withPending(async ({ url, keep, pend, posted, pending, postAll, settle }) => {
      const id = pend([{ path: "a.txt", line: 30, body: "Not yet" }], "Mine");

      keep(both);

      await expect(postAll()).resolves.toStrictEqual({
        kind: "stopped",
        why: "pending",
        url: `${url}#pullrequestreview-${id.replace("PRR_", "")}`,
      });
      await expect(settle()).resolves.toBe(true);
      expect(posted()).toMatchObject([
        { id, state: "PENDING", body: "Mine", comments: [{ body: "Not yet" }] },
      ]);
      expect(pending()).toMatchObject(both);
    });
  },
  timeout,
);

test.each([
  ["review", { "better-diff.review": "later" }],
  ["replies", { "better-diff.replies": "later" }],
  ["attempts to post the review", { "better-diff.posting.1a": { state: "later" } }],
])(
  "nothing's posted or settled where another version of the plugin keeps the %s as this one can't read, which stays so",
  async (kept, later) => {
    await withPending(async ({ github, workspace, keep, input, post, settle }) => {
      keep(both);

      const given = await input();
      const before = { ...workspace.metadata("w"), ...later };
      const why = `Another version of Better Diff keeps the ${kept} of workspace w.`;

      workspace.add("w", before);

      await expect(post(given)).rejects.toThrow(why);
      await expect(settle()).rejects.toThrow(why);
      expect(workspace.metadata("w")).toStrictEqual(before);
      expect(github.asked()).toStrictEqual([]);
    });
  },
  timeout,
);
