import type { RpcInput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";
import { z } from "zod";

import { reviewingThrough } from "../client/workspace-review";
import { reviewsKept } from "../server/reviews";
import { noReview, reviewChangeRpc, review as reviewSchema } from "../shared/review";
import type { Review } from "../shared/review";
import { action, changesOf } from "./review-actions";
import { reviewHost } from "./review-host";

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
