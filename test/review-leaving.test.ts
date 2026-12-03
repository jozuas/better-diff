import type { RpcInput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";
import { z } from "zod";

import { reviewingThrough } from "../client/workspace-review";
import { reviewsKept } from "../server/reviews";
import { takenOf } from "../shared/kept-review";
import { changedBy, noReview, reviewChangeRpc, review as reviewSchema } from "../shared/review";
import type { Review, ReviewChange } from "../shared/review";
import { action, changesOf } from "./review-actions";
import type { Action } from "./review-actions";
import { reviewHost } from "./review-host";
import { inTurn, keptOn, keptReview } from "./review-writes";
import type { Outcome } from "./review-writes";

// Once the promise is done, whether it failed or not.
async function finished(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    // Only that it's done matters.
  }
}

// A view of a workspace's review, alone on a client of the host, with the plugin's server, whose
// writes reach the server in the order the view sends them, as on Paseo's one connection, each when
// the scheduler picks, or, for those `reaches` says don't, can't reach it, and whose answers reach
// the view when the scheduler picks. Once the page goes away, every write sent reaches the server,
// and no answer reaches the view.
function leavingView(scheduler: fc.Scheduler, reaches: readonly boolean[]) {
  const host = reviewHost();
  const reviews = reviewsKept();
  let sent: Promise<void> = Promise.resolve();
  let tries = 0;
  let gone = false;

  host.add("w");

  async function reach(
    after: Promise<void>,
    write: RpcInput<typeof reviewChangeRpc>,
    reached: boolean,
  ): Promise<void> {
    await after;
    await scheduler.schedule(Promise.resolve(), "reaches the server");

    if (!reached) {
      throw new Error("The host can't be reached.");
    }

    await reviews.change(write, { paseo: host.paseo });
  }

  const review = reviewingThrough("w", {
    current: {
      change: async (write) => {
        const reaching = reach(
          sent,
          reviewChangeRpc.input.parse(write),
          gone || (reaches[tries] ?? true),
        );

        tries += 1;
        sent = finished(reaching);
        await reaching;
        await scheduler.schedule(Promise.resolve(), "answered");

        if (gone) {
          await new Promise<never>(() => {});
        }

        return {};
      },
      failed: () => {},
    },
  });

  return {
    review,
    leave: () => {
      gone = true;
      review.leave();
    },
    // Once every write sent has reached the server, or couldn't.
    reached: async () => {
      await sent;
    },
    kept: (): Review =>
      z
        .object({ review: reviewSchema })
        .default({ review: noReview })
        .parse(host.metadata("w")?.["better-diff.review"]).review,
  };
}

test("once the page goes away, the workspace keeps the review as its view showed it, though writes were unanswered or couldn't reach the server, whatever order the view's actions, its writes' arrival and their answers come in", async () => {
  vi.useFakeTimers();

  try {
    await fc.assert(
      fc.asyncProperty(
        fc.scheduler(),
        fc.array(action, { maxLength: 6 }),
        fc.array(fc.boolean()),
        async (scheduler, actions, reaches) => {
          const view = leavingView(scheduler, reaches);

          const acting = actions.map(async (each) => {
            await scheduler.schedule(Promise.resolve(), "acts");
            void view.review.change(...changesOf(view.review, each));
          });

          await scheduler.waitFor(Promise.all(acting));

          const shown = view.review.value();

          view.leave();
          await scheduler.waitFor(view.reached());

          expect(view.kept()).toStrictEqual(shown);
        },
      ),
    );
  } finally {
    vi.useRealTimers();
  }
});

// What a view whose page stays does next, or what happens to it: an action, the page starting to go
// away, or the oldest of what it sent that hasn't yet reaching the server, with what becomes of it
// at the host.
type Step =
  | { kind: "act"; action: Action }
  | { kind: "leave" }
  | { kind: "reach"; outcome: Outcome };

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 3,
    arbitrary: action.map((each): Step => ({ kind: "act", action: each })),
  },
  fc.constant<Step>({ kind: "leave" }),
  {
    weight: 3,
    arbitrary: fc
      .constantFrom<Outcome>("kept", "refused", "lost")
      .map((outcome): Step => ({ kind: "reach", outcome })),
  },
);

const commented: Step = {
  kind: "act",
  action: { kind: "add", target: { path: "a.txt", side: "new", line: 3 }, body: "Why?", pick: 0 },
};

const typing: Step = { kind: "act", action: { kind: "type", text: "Fix." } };

const refused: Step = { kind: "reach", outcome: "refused" };

interface Reaching {
  input: RpcInput<typeof reviewChangeRpc>;
  answer: () => void;
  fail: () => void;
}

// A view of a workspace's review, alone on a client of the host, with the plugin's server, whose
// page stays, and what it sends reaches the server, and is answered, one at a time, in the order
// sent, when the test says, with what the test says becomes of it at the host. It's never told of
// what the workspace keeps, so it shows its own writes, each once, in turn.
function stayingView() {
  const host = reviewHost();
  const reviews = reviewsKept();
  const reaching: Reaching[] = [];
  const written = new Map<number, ReviewChange[]>();

  host.add("w");

  const review = reviewingThrough("w", {
    current: {
      change: async (sent) => {
        const input = reviewChangeRpc.input.parse(sent);

        for (const { write, changes } of input.writes) {
          written.set(write, changes);
        }

        await new Promise<void>((resolve, reject) => {
          reaching.push({
            input,
            answer: resolve,
            fail: () => {
              reject(new Error("The host didn't keep it."));
            },
          });
        });

        return {};
      },
      failed: () => {},
    },
  });

  async function reach(outcome: Outcome): Promise<void> {
    const next = reaching.shift();

    if (next === undefined) {
      return;
    }

    host.fail(outcome === "refused");
    host.lose(outcome === "lost");

    try {
      await reviews.change(next.input, { paseo: host.paseo });
      next.answer();
    } catch {
      next.fail();
    }

    await vi.advanceTimersByTimeAsync(0);
  }

  // Has all it sent reach the server, which the host keeps, until it has no more to send, once it
  // has waited to try again what couldn't be kept.
  async function finish(): Promise<void> {
    if (reaching.length === 0) {
      await vi.advanceTimersByTimeAsync(5000);
    }

    if (reaching.length > 0) {
      await reach("kept");
      await finish();
    }
  }

  return {
    review,
    // Does the step, or has it happen.
    take: async (each: Step) => {
      if (each.kind === "act") {
        void review.change(...changesOf(review, each.action));
      } else if (each.kind === "leave") {
        review.leave();
      } else {
        await reach(each.outcome);
      }
    },
    finish,
    kept: () => keptReview(host),
    // The view's writes made one after another, as many as the workspace keeps the number of.
    made: (): Review => {
      const kept = keptOn(host);
      const taken = kept === undefined ? 0 : takenOf(kept, review.writer);

      return changedBy(
        noReview,
        Array.from({ length: taken }, (_, at) => written.get(at + 1) ?? []).flat(),
      );
    },
  };
}

test("while the page stays, though it started to go away, the workspace never keeps one of a view's writes without those before it, whatever the host couldn't keep, and keeps the review as the view shows it once all it sends is kept", async () => {
  vi.useFakeTimers();

  try {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 14 }), async (steps) => {
        const view = stayingView();

        await inTurn(steps, async (each) => {
          await view.take(each);

          expect(view.kept()).toStrictEqual(view.made());
        });

        await view.finish();

        expect(view.kept()).toStrictEqual(view.review.value());
      }),
      {
        examples: [
          [[commented, typing, { kind: "leave" }, refused, { kind: "reach", outcome: "kept" }]],
          [
            [
              commented,
              typing,
              { kind: "leave" },
              refused,
              refused,
              { kind: "reach", outcome: "kept" },
            ],
          ],
        ],
      },
    );
  } finally {
    vi.useRealTimers();
  }
});
