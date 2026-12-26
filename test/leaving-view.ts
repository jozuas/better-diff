import type { RpcInput } from "@getpaseo/plugin";
import type * as fc from "fast-check";
import { z } from "zod";

import { leftWrites } from "../client/left-writes";
import type { Sent } from "../client/left-writes";
import { reviewingThrough } from "../client/workspace-review";
import type { Reviewing } from "../client/workspace-review";
import { reviewsKept } from "../server/reviews";
import { noReview, reviewChangeRpc, review as reviewSchema } from "../shared/review";
import type { Review, ReviewChange } from "../shared/review";
import { pageStorage } from "./page-storage";
import { reviewHost } from "./review-host";

// Once the promise is done, whether it failed or not.
async function finished(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    // Only that it's done matters.
  }
}

interface LeavingView {
  review: Reviewing;
  // Has the page go away.
  leave: () => void;
  // Once every write sent has reached the server, or couldn't.
  reached: () => Promise<void>;
  // Once the workspace's next view, as Paseo's opened again, has had its first change kept.
  opened: () => Promise<void>;
  // What the workspace's views left that isn't kept yet.
  left: () => Sent<ReviewChange>[];
  // The review the workspace keeps.
  kept: () => Review;
}

// A view of a workspace's review, alone on a client of the host, with the plugin's server, whose
// writes reach the server in the order the view sends them, as on Paseo's one connection, each when
// the scheduler picks, or, for those `reaches` says don't, can't reach it, and whose answers reach
// the view when the scheduler picks. Once the page goes away, the writes sent then reach the server
// where they arrive, and no answer reaches the view.
export function leavingView(
  scheduler: fc.Scheduler,
  reaches: readonly boolean[],
  arrives: boolean,
): LeavingView {
  const storage = pageStorage();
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

  const review = reviewingThrough(
    "w",
    {
      current: {
        change: async (write) => {
          const reaching = reach(
            sent,
            reviewChangeRpc.input.parse(write),
            gone ? arrives : (reaches[tries] ?? true),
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
    },
    leftWrites("w", storage),
  );

  return {
    review,
    leave: () => {
      gone = true;
      review.leave();
    },
    reached: async () => {
      await sent;
    },
    opened: async () => {
      const next = reviewingThrough(
        "w",
        {
          current: {
            change: async (write) => {
              await reviews.change(reviewChangeRpc.input.parse(write), { paseo: host.paseo });

              return {};
            },
            failed: () => {},
          },
        },
        leftWrites("w", storage),
      );

      next.resend();
      await next.change({ kind: "unmark", paths: [] });
    },
    left: () => leftWrites("w", storage).read(),
    kept: () =>
      z
        .object({ review: reviewSchema })
        .default({ review: noReview })
        .parse(host.metadata("w")?.["better-diff.review"]).review,
  };
}
