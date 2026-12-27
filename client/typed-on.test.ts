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

// What's typed on, with no key pressed three times in a row, as no word has a letter.
const text = fc
  .array(
    fc.tuple(
      written.map((key) => pressOf(key)),
      without,
    ),
  )
  .filter((presses) =>
    presses.every(
      ([{ key }], at) => key !== presses[at - 1]?.[0].key || key !== presses[at - 2]?.[0].key,
    ),
  );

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
      text,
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

test("pressed again within 0.4 seconds of saving something, Enter does nothing, and later does what it does", () => {
  expect(
    heard(0, [
      [pressOf("Enter"), 150],
      [pressOf("Enter"), 249],
      [pressOf("Enter"), 1],
    ]),
  ).toStrictEqual(["typed", "typed", "other"]);
});

test("once something's typed on, Enter is typed on too, and so is what's typed after it", () => {
  expect(
    heard(0, [
      [pressOf("O"), 400],
      [pressOf("k"), 100],
      [pressOf("Enter"), 100],
      [pressOf("d"), 499],
    ]),
  ).toStrictEqual(["typed", "typed", "typed", "typed"]);
});

test("a key pressed again and again, as it does nothing, does what it does half a second after its first press", () => {
  fc.assert(
    fc.property(
      fc.nat(),
      text,
      fc.constantFrom("n", "x", "Backspace"),
      fc.array(fc.integer({ min: 0, max: 100 }), { maxLength: 4 }),
      (saved, before, key, waits) => {
        const waited = waits.reduce((all, after) => all + after, 0);

        const heardAll = heard(saved, [
          ...before,
          [pressOf("z"), 0],
          [pressOf(key), 0],
          ...waits.map((after) => [pressOf(key), after] as const),
          [pressOf(key), 499 - waited],
          [pressOf(key), 1],
        ]);

        expect(heardAll.at(-1)).toBe("over");
        expect(heardAll.slice(0, -1)).toStrictEqual(heardAll.slice(0, -1).map(() => "typed"));
      },
    ),
  );
});

test("another key typed after one pressed twice is typed on, by how long after the second it is", () => {
  expect(
    heard(0, [
      [pressOf("l"), 100],
      [pressOf("l"), 400],
      [pressOf("o"), 499],
      [pressOf("l"), 500],
    ]),
  ).toStrictEqual(["typed", "typed", "typed", "over"]);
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
