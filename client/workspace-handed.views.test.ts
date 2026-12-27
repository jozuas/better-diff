import * as fc from "fast-check";
import { expect, test } from "vitest";

import { handedToldIn } from "../shared/kept-handed";
import { handedChanges } from "../test/handed";
import { handedView, handedWorkspace } from "../test/handed-view";

// Views that write to the workspace, where the scheduler has each write reach it, its answer reach
// the view, and what's told of the workspace reach the view, in whatever order it picks.
function viewsOf(scheduler: fc.Scheduler, kept: ReturnType<typeof handedWorkspace>, count: number) {
  return Array.from({ length: count }, () => {
    const view = handedView({
      change: async (write) => {
        await scheduler.schedule(Promise.resolve(), "reaches the workspace");
        kept.keep(write);
        await scheduler.schedule(Promise.resolve(), "answered");

        return {};
      },
    });

    const queue: ReturnType<typeof kept.metadata>[] = [];

    async function tell(): Promise<void> {
      await scheduler.schedule(Promise.resolve(), "told");
      view.told(handedToldIn(queue.shift(), view.writer));
    }

    kept.watch(() => {
      queue.push(kept.metadata());
      void tell();
    });

    return view;
  });
}

test("once every view's changes of the threads sent are kept, and it's told of them, each shows those the workspace keeps, in whatever order they reach it", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.scheduler(),
      fc.array(fc.tuple(fc.nat(1), fc.array(handedChanges, { minLength: 1, maxLength: 3 })), {
        minLength: 1,
        maxLength: 6,
      }),
      async (scheduler, changes) => {
        const kept = handedWorkspace();
        const views = viewsOf(scheduler, kept, 2);

        await scheduler.waitFor(
          Promise.all(
            changes.map(async ([at, made]) => {
              await views[at]?.change(...made);
            }),
          ),
        );
        await scheduler.waitIdle();

        const { threads } = kept.kept();

        expect(views.map((view) => view.value())).toStrictEqual([threads, threads]);
      },
    ),
  );
});
