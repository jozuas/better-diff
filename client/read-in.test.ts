import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { latePresses, readIn } from "./read-in";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = fc.oneof(fc.nat(2 * readIn), fc.constantFrom(readIn - 1, readIn));

// What tells late presses, with what they're of last changed so long ago, and once before that.
function changedAgo(before: number, ago: number, isKeyed: boolean) {
  const late = latePresses(
    () => isKeyed,
    () => false,
  );

  late.changed();
  vi.advanceTimersByTime(before);
  late.changed();
  vi.advanceTimersByTime(ago);

  return late;
}

test("a key's press is late until what has focus has been what it is for long enough to be read, and the pointer's never is", () => {
  fc.assert(
    fc.property(wait, wait, (before, ago) => {
      expect(changedAgo(before, ago, true).isLate()).toBe(ago < readIn);
      expect(changedAgo(before, ago, false).isLate()).toBe(false);
    }),
  );
});

test("no press is late before anything changed", () => {
  const late = latePresses(
    () => true,
    () => false,
  );

  expect(late.isLate()).toBe(false);
});

test("no press is late as what has focus changes while an action runs, which may have changed it", () => {
  let isBusy = true;

  const late = latePresses(
    () => true,
    () => isBusy,
  );

  late.changed();

  expect(late.isLate()).toBe(false);

  isBusy = false;

  expect(late.isLate()).toBe(false);

  late.changed();

  expect(late.isLate()).toBe(true);
});
