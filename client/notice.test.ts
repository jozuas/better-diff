import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { notice } from "./notice";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// A notice, with what it said shows each time, undefined for nothing.
function notices() {
  const heard: (string | undefined)[] = [];

  const shown = notice<string>((what) => {
    heard.push(what);
  });

  return { heard, show: shown.show, dispose: shown.dispose };
}

test("shows what's given at once, for a second and a half", () => {
  const { heard, show } = notices();

  show("Copied");

  expect(heard).toStrictEqual(["Copied"]);

  vi.advanceTimersByTime(1499);

  expect(heard).toStrictEqual(["Copied"]);

  vi.advanceTimersByTime(1);

  expect(heard).toStrictEqual(["Copied", undefined]);
});

test("shows nothing more once disposed of, since nothing hears of it any more", () => {
  const { heard, show, dispose } = notices();

  show("Copied");
  dispose();
  vi.advanceTimersByTime(1500);

  expect(heard).toStrictEqual(["Copied"]);
});

type Step = { kind: "show"; what: string } | { kind: "wait"; milliseconds: number };

const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ kind: fc.constant("show"), what: fc.constantFrom("a", "b") }),
  fc.record({
    kind: fc.constant("wait"),
    milliseconds: fc.constantFrom(500, 1000, 1499, 1500, 3000),
  }),
);

// How long it's been since the notice was made, and what it was last given, and when.
interface Model {
  now: number;
  last?: { what: string; at: number };
}

// Takes the step on the notice, and on its model.
function takeStep(show: (what: string) => void, model: Model, next: Step): Model {
  if (next.kind === "show") {
    show(next.what);

    return { now: model.now, last: { what: next.what, at: model.now } };
  }

  vi.advanceTimersByTime(next.milliseconds);

  return { ...model, now: model.now + next.milliseconds };
}

// What the model says shows: what the notice was last given, if that was less than a second and a
// half ago.
function shownOf({ now, last }: Model): string | undefined {
  return last !== undefined && now - last.at < 1500 ? last.what : undefined;
}

test("shows what was last given while it was given less than a second and a half ago, and else nothing", () => {
  fc.assert(
    fc.property(fc.array(step), (steps) => {
      vi.clearAllTimers();

      const { heard, show } = notices();
      let model: Model = { now: 0 };

      for (const next of steps) {
        model = takeStep(show, model, next);

        expect(heard.at(-1)).toBe(shownOf(model));
      }
    }),
    {
      examples: [
        [
          [
            { kind: "show", what: "a" },
            { kind: "wait", milliseconds: 1000 },
            { kind: "show", what: "a" },
            { kind: "wait", milliseconds: 1000 },
          ],
        ],
      ],
    },
  );
});
