import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { refreshOnChanges } from "./refresh";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// How a refresh goes: how many milliseconds it takes, none by default, and whether it fails.
interface Outcome {
  takes?: number;
  fails: boolean;
}

async function elapsed(milliseconds: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// A view that shows the changes at "a", told that they're at "b", whose refreshes go as the outcomes
// say, in turn, and don't fail after the last, with when each began, in milliseconds since the
// first, and for what version.
function followed(outcomes: readonly Outcome[]) {
  const start = Date.now();
  const began: [number, string][] = [];

  const following = refreshOnChanges(async (version) => {
    const { takes = 0, fails } = outcomes[began.length] ?? { fails: false };

    began.push([Date.now() - start, version]);
    await (takes === 0 ? Promise.resolve() : elapsed(takes));

    if (fails) {
      throw new Error("The refresh failed.");
    }
  }, new AbortController().signal);

  following.read("a");
  following.told("b");

  return { following, began };
}

function failing(times: number): Outcome[] {
  return Array.from({ length: times }, () => ({ fails: true }));
}

test("a refresh that fails again and again is tried again a second later, and then after twice as long each time", async () => {
  const { began } = followed(failing(5));

  await vi.runAllTimersAsync();

  expect(began).toStrictEqual([
    [0, "b"],
    [1000, "b"],
    [3000, "b"],
    [7000, "b"],
    [15_000, "b"],
    [31_000, "b"],
  ]);
});

test("a refresh that keeps failing is tried again every minute at most", async () => {
  const { began } = followed(failing(9));

  await vi.runAllTimersAsync();

  expect(began.slice(6).map(([at]) => at)).toStrictEqual([63_000, 123_000, 183_000, 243_000]);
});

test("a refresh that takes long and fails again is tried again after twice as long as it took, and then after twice that", async () => {
  const { began } = followed([
    { takes: 2000, fails: true },
    { takes: 2000, fails: true },
  ]);

  await vi.runAllTimersAsync();

  expect(began.map(([at]) => at)).toStrictEqual([0, 6000, 16_000]);
});

test("a refresh that took longer than a minute and fails again is rested after as long as after one failure", async () => {
  const { began } = followed([
    { takes: 40_000, fails: true },
    { takes: 40_000, fails: true },
  ]);

  await vi.runAllTimersAsync();

  expect(began.map(([at]) => at)).toStrictEqual([0, 120_000, 240_000]);
});

test("once the changes are told to be at another version, a refresh is tried at once, though one that failed again is rested after, and one that fails then is tried again a second later", async () => {
  const { following, began } = followed(failing(4));

  await vi.advanceTimersByTimeAsync(5000);
  following.told("c");
  await vi.runAllTimersAsync();

  expect(began.slice(2)).toStrictEqual([
    [3000, "b"],
    [5000, "c"],
    [6000, "c"],
  ]);
});

test("the changes told to be at another version within a second of a refresh that failed again are refreshed once the second is over", async () => {
  const { following, began } = followed(failing(2));

  await vi.advanceTimersByTimeAsync(1500);
  following.told("c");
  await vi.runAllTimersAsync();

  expect(began).toStrictEqual([
    [0, "b"],
    [1000, "b"],
    [2000, "c"],
  ]);
});

test("the changes told to be at the version whose refresh failed again don't have it tried sooner", async () => {
  const { following, began } = followed(failing(3));

  await vi.advanceTimersByTimeAsync(5000);
  following.told("b");
  await vi.runAllTimersAsync();

  expect(began.map(([at]) => at)).toStrictEqual([0, 1000, 3000, 7000]);
});

test("once the changes are told to be at the version shown, and then at the one whose refresh failed again, it's tried at once, and again a second later", async () => {
  const { following, began } = followed(failing(4));

  await vi.advanceTimersByTimeAsync(4500);
  following.told("a");
  await vi.advanceTimersByTimeAsync(500);
  following.told("b");
  await vi.runAllTimersAsync();

  expect(began.slice(3)).toStrictEqual([
    [5000, "b"],
    [6000, "b"],
  ]);
});

test("a refresh that fails after one that didn't, for another version, is tried again a second later", async () => {
  const { following, began } = followed([{ fails: true }, { fails: false }, { fails: true }]);

  await vi.advanceTimersByTimeAsync(5000);
  following.told("c");
  await vi.runAllTimersAsync();

  expect(began).toStrictEqual([
    [0, "b"],
    [1000, "b"],
    [5000, "c"],
    [6000, "c"],
  ]);
});
