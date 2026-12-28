import { setImmediate } from "node:timers/promises";

import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { timeRun } from "./run-time";
import type { Process } from "./run-time";

// Not immediates, which run once the event loop has heard of exits, as they do here once the
// process stood in for has been told it's over.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// How a process ends: by exiting, or by a signal.
type Ending = "exit" | "signal";

// A process that runs until it's ended, and then its output is.
interface Running {
  child: Process;
  end: (ending: Ending) => void;
  close: () => void;
}

function running(): Running {
  const listeners: (() => void)[] = [];

  const child: Process = {
    exitCode: null,
    signalCode: null,
    once: (_, listener) => {
      listeners.push(listener);

      return child;
    },
  };

  return {
    child,
    end: (ending) => {
      if (ending === "exit") {
        child.exitCode = 0;
      } else {
        child.signalCode = "SIGTERM";
      }
    },
    close: () => {
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

// Has the event loop be busy for each of the times in turn, and hear between them of the process's
// exit, once it has run as long as it does. Gives how long it had run when it was last known to be
// running, and how long timeRun tells that it ran.
async function time(
  runs: number,
  ending: Ending,
  busy: readonly number[],
): Promise<{ known: number; told: number[] }> {
  const { child, end, close } = running();
  const told: number[] = [];

  timeRun(child, (milliseconds) => {
    told.push(milliseconds);
  });

  async function runFrom(now: number, [next = 1, ...rest]: readonly number[]): Promise<number> {
    vi.advanceTimersByTime(next);

    if (now + next >= runs) {
      end(ending);
      await setImmediate();
      close();

      return now;
    }

    await setImmediate();

    const known = await runFrom(now + next, rest);

    return known;
  }

  const known = await runFrom(0, busy);

  return { known, told };
}

test("tells how long a process ran, once, but for less than ten milliseconds, and never longer, however late the event loop hears of its exit", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 300 }),
      fc.constantFrom<Ending>("exit", "signal"),
      fc.array(fc.integer({ min: 1, max: 400 }), { maxLength: 20 }),
      async (runs, ending, busy) => {
        const { known, told } = await time(runs, ending, busy);

        expect(told).toHaveLength(1);

        const [ran = Number.NaN] = told;

        expect(ran).toBeLessThanOrEqual(known);
        expect(ran).toBeGreaterThan(known - 10);
        expect(vi.getTimerCount()).toBe(0);
      },
    ),
  );
});
