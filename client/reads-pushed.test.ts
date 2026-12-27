import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { readsPushed } from "./reads-pushed";

type Told = Parameters<ReturnType<typeof readsPushed>["told"]>[0];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const before: Told = { here: "1111aaaa", pushed: "1111aaaa", state: undefined, base: "main" };
const pushed: Told = { ...before, here: "2222bbbb", pushed: "2222bbbb" };

// What reads the pull request, whose branch is at each of the commits in turn, and then at the last of
// them, with how often it has.
function readingOf(heads: readonly (string | undefined)[]) {
  const reads: (string | undefined)[] = [];

  const pushes = readsPushed(async () => {
    const at = heads[Math.min(reads.length, heads.length - 1)];

    reads.push(at);

    const head = await Promise.resolve(at);

    return head;
  });

  return { ...pushes, reads };
}

// Each unlike the others in one thing or more.
const told = fc.constantFrom<Told[]>(
  before,
  pushed,
  { ...before, here: null },
  { ...before, here: "2222bbbb" },
  { ...before, pushed: null },
  { ...before, state: "merged" },
  { ...before, state: "closed" },
  { ...before, base: "next" },
);

test("the pull request is read again as often as its branch is somewhere else here, or on its remote, or Paseo says something else has become of it, or that it's into another", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(told, { minLength: 1, maxLength: 8 }), async (each) => {
      const { reads, ...pushes } = readingOf([undefined]);

      for (const now of each) {
        pushes.told({ ...now });
      }

      await vi.runAllTimersAsync();

      const moves = each.slice(1).filter((now, at) => now !== each[at]);

      expect(reads).toHaveLength(moves.length);
    }),
  );
});

test("it's read once more a little later where it isn't at the commit pushed yet, and then no more", async () => {
  const { reads, ...pushes } = readingOf(["1111aaaa"]);

  pushes.told(before);
  pushes.told(pushed);
  await vi.advanceTimersByTimeAsync(4999);

  expect(reads).toHaveLength(1);

  await vi.advanceTimersByTimeAsync(1);

  expect(reads).toHaveLength(2);

  await vi.runAllTimersAsync();

  expect(reads).toHaveLength(2);
});

test("it isn't read once more where it's at the commit pushed, or that couldn't be read, or nothing's been pushed", async () => {
  const cases: [head: string | undefined, now: Told][] = [
    ["2222bbbb", pushed],
    [undefined, pushed],
    ["1111aaaa", { ...before, here: "2222bbbb", pushed: null }],
  ];

  const all = cases.map(([head, now]) => {
    const { reads, ...pushes } = readingOf([head]);

    pushes.told(before);
    pushes.told(now);

    return reads;
  });

  await vi.runAllTimersAsync();

  expect(all).toStrictEqual([["2222bbbb"], [undefined], ["1111aaaa"]]);
});

test("what's pushed next is read for at once, and once more a little later, in place of what was pushed before it", async () => {
  const { reads, ...pushes } = readingOf(["1111aaaa"]);

  pushes.told(before);
  pushes.told(pushed);
  await vi.advanceTimersByTimeAsync(4000);
  pushes.told({ ...pushed, here: "3333cccc", pushed: "3333cccc" });
  await vi.advanceTimersByTimeAsync(4999);

  expect(reads).toHaveLength(2);

  await vi.runAllTimersAsync();

  expect(reads).toHaveLength(3);
});

test("a read that's answered once another commit has been pushed isn't what's read again for", async () => {
  const { reads, ...pushes } = readingOf(["1111aaaa", "3333cccc"]);

  pushes.told(before);
  pushes.told(pushed);
  pushes.told({ ...pushed, here: "3333cccc", pushed: "3333cccc" });
  await vi.runAllTimersAsync();

  expect(reads).toStrictEqual(["1111aaaa", "3333cccc"]);
});

test("nothing's read once it's stopped, though it was to be, or was being read", async () => {
  const waiting = readingOf(["1111aaaa"]);

  waiting.told(before);
  waiting.told(pushed);
  await vi.advanceTimersByTimeAsync(1);
  waiting.stop();
  await vi.runAllTimersAsync();

  expect(waiting.reads).toHaveLength(1);

  const reading = readingOf(["1111aaaa"]);

  reading.told(before);
  reading.told(pushed);
  reading.stop();
  await vi.runAllTimersAsync();

  expect(reading.reads).toHaveLength(1);
});
