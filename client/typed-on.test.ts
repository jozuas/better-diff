import * as fc from "fast-check";
import { expect, test } from "vitest";

import { typedOnAfter } from "./typed-on";
import type { TypedOn } from "./typed-on";

interface Press {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
}

function pressOf(key: string, held: Partial<Press> = {}): Press {
  return { key, ctrlKey: false, metaKey: false, ...held };
}

// Keys that write something, or take it back: any character, as a layout's own, or one of two units.
const written = fc.oneof(
  fc.constantFrom("a", " ", "?", "é", "ж", "😀", "Backspace"),
  fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 1 }),
);

// How long after the one before a key's pressed, in milliseconds, without a pause, and with one.
const without = fc.integer({ min: 0, max: 499 });
const pause = fc.integer({ min: 500, max: 100_000 });

// What each key is, pressed so long after the one before, the first after Enter saved something.
function heard(saved: number, presses: readonly (readonly [Press, number])[]): TypedOn[] {
  const typedOn = typedOnAfter(saved);
  let at = saved;

  return presses.map(([press, after]) => {
    at += after;

    return typedOn(press, at);
  });
}

test("what's written on after Enter saved something is typed on, however long that takes, until there's a pause, whatever key ends it", () => {
  fc.assert(
    fc.property(
      fc.nat(),
      fc.array(
        fc.tuple(
          written.map((key) => pressOf(key)),
          without,
        ),
      ),
      fc.oneof(written, fc.constantFrom("Enter", "ArrowDown", "Escape", "Tab")),
      pause,
      (saved, typed, last, after) => {
        expect(heard(saved, [...typed, [pressOf(last), after]])).toStrictEqual([
          ...typed.map(() => "typed"),
          "over",
        ]);
      },
    ),
    { examples: [[0, [[pressOf("a"), 499]], "b", 500]] },
  );
});

test("an arrow or Escape does what it does at once, and ends what's typed on", () => {
  for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Escape"]) {
    expect(heard(0, [[pressOf(key), 1]])).toStrictEqual(["over"]);
    expect(
      heard(0, [
        [pressOf("a"), 1],
        [pressOf(key), 1],
      ]),
    ).toStrictEqual(["typed", "over"]);
  }
});

test("pressed again right after it saved something, Enter does what it does, but once something's typed on, is typed on too", () => {
  expect(
    heard(0, [
      [pressOf("Enter"), 100],
      [pressOf("O"), 100],
      [pressOf("k"), 100],
      [pressOf("Enter"), 100],
      [pressOf("d"), 499],
    ]),
  ).toStrictEqual(["other", "typed", "typed", "typed", "typed"]);
});

test("a key that writes nothing does what it does, and what's typed on goes on after it, but for the pause it's in", () => {
  for (const press of [
    pressOf("Shift"),
    pressOf("Tab"),
    pressOf("f", { ctrlKey: true }),
    pressOf("f", { metaKey: true }),
  ]) {
    expect(
      heard(0, [
        [press, 300],
        [pressOf("a"), 199],
        [press, 300],
        [pressOf("a"), 200],
      ]),
    ).toStrictEqual(["other", "typed", "other", "over"]);
  }
});
