import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { leftWrites } from "../client/left-writes";
import { reviewingThrough } from "../client/workspace-review";
import { reviewsKept } from "../server/reviews";
import { toldIn } from "../shared/kept-review";
import { noReview } from "../shared/review";
import { leavingView } from "./leaving-view";
import { pageStorage } from "./page-storage";
import { action, changesOf } from "./review-actions";
import { change, hostWith, keptReview, settled, typed } from "./review-writes";

test("once the workspace's next view opens, the workspace keeps the review as the view before showed it, though what that sent as its page went away may never have arrived, nor its writes before, and nothing's left", async () => {
  vi.useFakeTimers();

  try {
    await fc.assert(
      fc.asyncProperty(
        fc.scheduler(),
        fc.array(action, { maxLength: 6 }),
        fc.array(fc.boolean()),
        fc.boolean(),
        async (scheduler, actions, reaches, arrives) => {
          const view = leavingView(scheduler, reaches, arrives);

          const acting = actions.map(async (each) => {
            await scheduler.schedule(Promise.resolve(), "acts");
            void view.review.change(...changesOf(view.review, each));
          });

          await scheduler.waitFor(Promise.all(acting));

          const shown = view.review.value();

          view.leave();
          await scheduler.waitFor(view.reached());
          await view.opened();

          expect(view.kept()).toStrictEqual(shown);
          expect(view.left()).toStrictEqual([]);
        },
      ),
    );
  } finally {
    vi.useRealTimers();
  }
});

test.each([
  ["stays as it was typed, where it's still what it was before", "Old.", { message: "Fix these." }],
  [
    "is kept beside one typed since on another client",
    "Typed since.",
    { message: "Typed since.", late: [{ text: "Fix these." }] },
  ],
])(
  "a message left as the page went away, once the workspace's next view sends it, %s",
  async (_, now, keeps) => {
    const storage = pageStorage();
    const host = hostWith();
    const reviews = reviewsKept();

    const leaving = reviewingThrough(
      "w",
      {
        current: {
          change: async () => {
            await new Promise<never>(() => {});

            return {};
          },
          failed: () => {},
        },
      },
      leftWrites("w", storage),
    );

    await change(reviews, host, { writer: "other", write: 1, changes: [typed("Old.")] });
    leaving.told(toldIn(host.metadata("w"), leaving.writer));
    void leaving.change(typed("Fix", "Old."));
    void leaving.change(typed("Fix these.", "Fix"));
    leaving.leave();
    await change(reviews, host, { writer: "other", write: 2, changes: [typed(now, "Old.")] });

    const next = reviewingThrough(
      "w",
      {
        current: {
          change: async (write) => {
            await reviews.change(write, { paseo: host.paseo });

            return {};
          },
          failed: () => {},
        },
      },
      leftWrites("w", storage),
    );

    next.resend();
    await settled();

    expect(keptReview(host)).toStrictEqual({ ...noReview, ...keeps });
  },
);
