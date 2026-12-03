import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { atMost } from "./at-most";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function elapsed(milliseconds: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// Tasks given all at once, each taking as long as it's said to, and failing or not, with which
// started, in order, and how many were running at once at most.
function given(most: number, tasks: readonly { takes: number; fails: boolean }[]) {
  const limited = atMost(most);
  const started: number[] = [];
  let running = 0;
  let peak = 0;

  const done = tasks.map(async ({ takes, fails }, index) => {
    try {
      const answer = await limited(async () => {
        started.push(index);
        running += 1;
        peak = Math.max(peak, running);
        await elapsed(takes);
        running -= 1;

        if (fails) {
          throw new Error(`Task ${index} failed.`);
        }

        return `answer ${index}`;
      });

      return answer;
    } catch (error) {
      return String(error);
    }
  });

  return { done, started, peak: () => peak };
}

// What a task given at the index is answered with, or how it fails.
function answerOf({ fails }: { fails: boolean }, index: number): string {
  return fails ? `Error: Task ${index} failed.` : `answer ${index}`;
}

const tasks = fc.array(
  fc.record(
    { takes: fc.integer({ min: 1, max: 50 }), fails: fc.boolean() },
    { noNullPrototype: true },
  ),
  { maxLength: 12 },
);

test("runs every task it's given, in the order given, as many at once as it may at most and no more, and answers each with what it does, or fails as it does", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 1, max: 4 }), tasks, async (most, each) => {
      const { done, started, peak } = given(most, each);

      await vi.runAllTimersAsync();

      await expect(Promise.all(done)).resolves.toStrictEqual(each.map(answerOf));
      expect(started).toStrictEqual(each.map((_, index) => index));
      expect(peak()).toBe(Math.min(most, each.length));
    }),
  );
});

test("starts a task that waits as soon as one that's running is done, or fails, and no sooner", async () => {
  const { started } = given(2, [
    { takes: 30, fails: true },
    { takes: 10, fails: false },
    { takes: 100, fails: false },
    { takes: 100, fails: false },
  ]);

  await vi.advanceTimersByTimeAsync(9);

  expect(started).toStrictEqual([0, 1]);

  await vi.advanceTimersByTimeAsync(1);

  expect(started).toStrictEqual([0, 1, 2]);

  await vi.advanceTimersByTimeAsync(19);

  expect(started).toStrictEqual([0, 1, 2]);

  await vi.advanceTimersByTimeAsync(1);

  expect(started).toStrictEqual([0, 1, 2, 3]);
});

test("a task told to stop by its turn isn't run, and fails, and the next takes its turn", async () => {
  const limited = atMost(1);
  const stopping = new AbortController();
  const ran: string[] = [];

  async function run(name: string, signal?: AbortSignal): Promise<string> {
    try {
      await limited(async () => {
        ran.push(name);
        await elapsed(10);
      }, signal);

      return "ran";
    } catch (error) {
      return String(error);
    }
  }

  const all = Promise.all([run("first"), run("stopped", stopping.signal), run("last")]);

  stopping.abort();
  await vi.runAllTimersAsync();

  await expect(all).resolves.toStrictEqual([
    "ran",
    "Error: The task was told to stop before its turn.",
    "ran",
  ]);
  expect(ran).toStrictEqual(["first", "last"]);
});

test("a task told to stop only once it's running runs to its end, as does one never told to", async () => {
  const limited = atMost(1);
  const stopping = new AbortController();

  const ran = limited(async () => {
    await elapsed(10);

    return "ran";
  }, stopping.signal);

  await vi.advanceTimersByTimeAsync(5);
  stopping.abort();
  await vi.runAllTimersAsync();

  await expect(ran).resolves.toBe("ran");
});

test("once those running are done, as many may run at once again, of those given later", async () => {
  const limited = atMost(2);
  const started: string[] = [];

  async function start(name: string): Promise<void> {
    await limited(async () => {
      started.push(name);
      await elapsed(10);
    });
  }

  await Promise.all([start("a"), start("b"), start("c"), vi.runAllTimersAsync()]);

  const later = Promise.all([start("d"), start("e"), start("f")]);

  await vi.advanceTimersByTimeAsync(5);

  expect(started).toStrictEqual(["a", "b", "c", "d", "e"]);

  await vi.runAllTimersAsync();
  await later;

  expect(started).toStrictEqual(["a", "b", "c", "d", "e", "f"]);
});
