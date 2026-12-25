import * as fc from "fast-check";
import { expect, test } from "vitest";

import { leftWrites } from "../client/left-writes";
import { reviewingThrough } from "../client/workspace-review";
import type { Reviewing } from "../client/workspace-review";
import { reviewsKept } from "../server/reviews";
import { pendingIn, toldIn } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { reviewChangeRpc } from "../shared/review";
import type { Review, ReviewChange } from "../shared/review";
import { pageStorage } from "./page-storage";
import { action, adding, changesOf } from "./review-actions";
import type { Action } from "./review-actions";
import { reviewHost } from "./review-host";
import { keptReview } from "./review-writes";

// The ids of the comments the changes make.
function madeBy(changes: readonly ReviewChange[]): number[] {
  return changes.flatMap((change) => (change.kind === "add" ? [change.comment.id] : []));
}

// The comments each view made, and those of them a view didn't show after it made them.
function madeComments() {
  const made = new Map<View, number[]>();
  const missing: number[] = [];

  return {
    missing,
    made: (view: View, changes: readonly ReviewChange[]) => {
      made.set(view, [...(made.get(view) ?? []), ...madeBy(changes)]);
    },
    shown: (view: View) => {
      const shown = new Set(view.review.value().comments.map(({ id }) => id));

      missing.push(...(made.get(view) ?? []).filter((id) => !shown.has(id)));
    },
  };
}

// A view of a workspace's review, on a client of the host, with what it does to the review.
interface View {
  review: Reviewing;
  actions: Action[];
}

// Views of a workspace's review, each on a client of the host, doing what each is given to, with
// the plugin's server, where the scheduler has each write reach the server, its answer reach the
// view, and what Paseo tells the view's client of the workspace's metadata, as the view opens and
// each time the host keeps it, reach the view, in the order it was told, in whatever order it
// picks. Each reads what crosses to the other as Paseo does, by the contracts.
function clients(scheduler: fc.Scheduler, acts: readonly Action[][]) {
  const host = reviewHost();
  const reviews = reviewsKept();
  const failures: string[] = [];

  host.add("w");

  const views = acts.map((actions): View => {
    const queue: Metadata[] = [];

    const review = reviewingThrough(
      "w",
      {
        current: {
          change: async (write) => {
            await scheduler.schedule(Promise.resolve(), "reaches the server");

            const answer = await reviews.change(reviewChangeRpc.input.parse(write), {
              paseo: host.paseo,
            });

            await scheduler.schedule(Promise.resolve(), "answered");

            return reviewChangeRpc.output.parse(answer);
          },
          failed: () => {
            failures.push("failed");
          },
        },
      },
      leftWrites("w", pageStorage()),
    );

    async function deliver(): Promise<void> {
      await scheduler.schedule(Promise.resolve(), "told");

      const next = queue.shift();

      if (next !== undefined) {
        review.told(toldIn(next, review.writer));
      }
    }

    function tell(metadata: Metadata): void {
      queue.push(metadata);
      void deliver();
    }

    tell(host.metadata("w") ?? {});
    host.watch("w", tell);

    return { review, actions };
  });

  return {
    views,
    failures,
    kept: (): Review => keptReview(host),
    metadata: () => host.metadata("w") ?? {},
  };
}

// Has each view do what it's given to, each when the scheduler picks, and make the changes that
// makes, with what hears each view's changes, and resolves once every view's changes are kept and
// every view's been told of them.
async function act(
  scheduler: fc.Scheduler,
  views: readonly View[],
  heard: (view: View, changes: readonly ReviewChange[]) => void = () => {},
): Promise<void> {
  const changing = views.flatMap((view) =>
    view.actions.map(async (done) => {
      await scheduler.schedule(Promise.resolve(), "acts");

      const changes = changesOf(view.review, done);

      heard(view, changes);
      await view.review.change(...changes);
    }),
  );

  await scheduler.waitFor(Promise.all(changing));
  await scheduler.waitIdle();
}

test("each view's changes are kept, and once every view's been told of them, every view shows the review the workspace keeps, whatever order the writes, answers and what Paseo tells of the workspace reach them in", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.scheduler(),
      fc.array(fc.array(action, { maxLength: 4 }), { minLength: 1, maxLength: 3 }),
      async (scheduler, acts) => {
        const { views, failures, kept } = clients(scheduler, acts);

        await act(scheduler, views);

        const expected = kept();

        expect(views.map(({ review }) => review.value())).toStrictEqual(views.map(() => expected));
        expect(failures).toStrictEqual([]);
      },
    ),
  );
});

test("a comment a view made shows there from then on, whatever order the writes, answers and what Paseo tells of the workspace reach the views in, while no view deletes it", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.scheduler(),
      fc.array(fc.array(adding, { maxLength: 3 }), { minLength: 1, maxLength: 3 }),
      async (scheduler, acts) => {
        const { views } = clients(scheduler, acts);
        const made = madeComments();

        for (const view of views) {
          view.review.subscribe(() => {
            made.shown(view);
          });
        }

        await act(scheduler, views, made.made);

        expect(made.missing).toStrictEqual([]);
      },
    ),
  );
});

test("a workspace's row in Paseo's sidebar says as many comments are pending as every view shows, once every view's been told of the changes", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.scheduler(),
      fc.array(fc.array(action, { maxLength: 4 }), { minLength: 1, maxLength: 3 }),
      async (scheduler, acts) => {
        const { views, metadata } = clients(scheduler, acts);

        await act(scheduler, views);

        expect(views.map(() => pendingIn(metadata()))).toStrictEqual(
          views.map(({ review }) => review.value().comments.length),
        );
      },
    ),
  );
});

test("a view shows the review the workspace keeps, rather than its own changes the workspace kept before, as one another view deleted since, though the plugin's server started again meanwhile", async () => {
  const host = reviewHost();
  const first = reviewsKept();
  const comment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" } as const;

  host.add("w");

  const review = reviewingThrough(
    "w",
    {
      current: {
        change: async (write) => {
          const answer = await first.change(reviewChangeRpc.input.parse(write), {
            paseo: host.paseo,
          });

          return reviewChangeRpc.output.parse(answer);
        },
        failed: () => {},
      },
    },
    leftWrites("w", pageStorage()),
  );

  await review.change({ kind: "add", comment });
  await reviewsKept().change(
    {
      workspace: "w",
      writer: "other",
      writes: [{ write: 1, changes: [{ kind: "delete", id: 2 }] }],
    },
    { paseo: host.paseo },
  );
  review.told(toldIn(host.metadata("w"), review.writer));

  expect(review.value().comments).toStrictEqual([]);
});
