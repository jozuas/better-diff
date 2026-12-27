import * as fc from "fast-check";
import { afterEach, expect, test, vi } from "vitest";

import { opening, placeAbove } from "./opening";

// Opens it that many times over, before any is read, and the numbers of those shown, in order, once the scheduler has them read.
function opened(scheduler: fc.Scheduler, times: number) {
  const { open, giveUp } = opening();
  const shown: number[] = [];

  function openTimes(): void {
    for (let time = 1; time <= times; time += 1) {
      void open(
        async () => {
          const read = await scheduler.schedule(Promise.resolve(time), "read");

          return read;
        },
        (read) => {
          shown.push(read);
        },
      );
    }
  }

  openTimes();

  return { shown, giveUp, openTimes };
}

afterEach(() => {
  vi.useRealTimers();
});

const times = fc.integer({ min: 1, max: 5 });

test("of all opened before they're read, only the last shows, in whichever order they're read", async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), times, async (scheduler, count) => {
      const { shown } = opened(scheduler, count);

      await scheduler.waitIdle();

      expect(shown).toStrictEqual([count]);
    }),
  );
});

test("nothing given up before it's read shows, and what's opened after that does", async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), times, async (scheduler, count) => {
      const { shown, giveUp, openTimes } = opened(scheduler, count);

      giveUp();
      await scheduler.waitIdle();

      expect(shown).toStrictEqual([]);

      openTimes();
      await scheduler.waitIdle();

      expect(shown).toStrictEqual([count]);
    }),
  );
});

test("what opens above a button goes at its top right corner, as of when it's been measured", async () => {
  vi.useFakeTimers({ now: 1000 });

  const button = {
    measureInWindow: (onMeasured: (x: number, y: number, width: number) => void) => {
      setTimeout(() => {
        onMeasured(100, 40, 25);
      }, 50);
    },
  };

  const place = placeAbove(button);

  await vi.advanceTimersByTimeAsync(50);

  await expect(place).resolves.toStrictEqual({ point: { x: 125, y: 40 }, now: 1050 });
});

test("where the button's gone, there's nowhere for it to go", async () => {
  await expect(placeAbove(null)).resolves.toBeUndefined();
});
