import { expect, test, vi } from "vitest";

import { reviewKeys } from "./review-keys";

test("the review opens with what last asked to open it, until it no longer does, and then nothing does", () => {
  const keys = reviewKeys();
  const first = vi.fn<() => void>();
  const second = vi.fn<() => void>();

  expect(keys.open()).toBe(false);

  const removeFirst = keys.addOpener(first);

  expect(keys.open()).toBe(true);

  const removeSecond = keys.addOpener(second);

  removeFirst();

  expect(keys.open()).toBe(true);

  removeSecond();

  expect(keys.open()).toBe(false);
  expect([first.mock.calls.length, second.mock.calls.length]).toStrictEqual([1, 1]);
});
