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

const twoWritten = fc.tuple(written, written).filter(([one, other]) => one !== other);

// How long after the one before a key's pressed, in milliseconds, without a pause, and with one.
const without = fc.integer({ min: 0, max: 499 });
const pause = fc.integer({ min: 500, max: 100_000 });

const text = fc.array(
  fc.tuple(
    written.map((key) => pressOf(key)),
    without,
  ),
);

// What each key is, pressed so long after the one before, the first after Enter saved something, or what
// was typed in went while someone was typing.
function heard(
  saved: number,
  presses: readonly (readonly [Press, number])[],
  typing = false,
): TypedOn[] {
  const typedOn = typedOnAfter(saved, typing);
  let at = saved;

  return presses.map(([press, after]) => {
    at += after;

    return typedOn(press, at);
  });
}

test("the first key typed after Enter saved something waits, however often it's pressed again, until another's typed, from which on what's written is typed on, however long that takes, until there's a pause, whatever key ends it", () => {
  fc.assert(
    fc.property(
      fc.nat(),
      twoWritten,
      fc.array(without, { minLength: 1, maxLength: 3 }),
      text,
      fc.oneof(written, fc.constantFrom("Enter", "ArrowDown", "Escape", "Tab")),
      pause,
      (saved, [first, other], waits, typed, last, after) => {
        expect(
          heard(saved, [
            ...waits.map((wait) => [pressOf(first), wait] as const),
            [pressOf(other), 499],
            ...typed,
            [pressOf(last), after],
          ]),
        ).toStrictEqual([
          ...waits.map(() => "waits"),
          "typed",
          ...typed.map(() => "typed"),
          "over",
        ]);
      },
    ),
    { examples: [[0, ["a", "b"], [499], [[pressOf("a"), 499]], "b", 500]] },
  );
});

test("nothing typed waits as what someone was typing in went, but does nothing until there's a pause", () => {
  fc.assert(
    fc.property(fc.nat(), text, written, pause, (gone, typed, last, after) => {
      expect(heard(gone, [...typed, [pressOf(last), after]], true)).toStrictEqual([
        ...typed.map(() => "typed"),
        "over",
      ]);
    }),
  );
  expect(heard(0, [[pressOf("Enter"), 499]], true)).toStrictEqual(["typed"]);
});

test("a key first typed after a pause does what it does at once", () => {
  expect(heard(0, [[pressOf("t"), 500]])).toStrictEqual(["over"]);
});

test("an arrow or Escape does what it does at once, and ends what's typed on", () => {
  for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Escape"]) {
    expect(heard(0, [[pressOf(key), 1]])).toStrictEqual(["over"]);
    expect(
      heard(0, [
        [pressOf("a"), 1],
        [pressOf("b"), 1],
        [pressOf(key), 1],
      ]),
    ).toStrictEqual(["waits", "typed", "over"]);
  }
});

test("pressed again within 0.4 seconds of saving something, Enter does nothing, and later does what it does", () => {
  fc.assert(
    fc.property(fc.nat(), (saved) => {
      expect(
        heard(saved, [
          [pressOf("Enter"), 150],
          [pressOf("Enter"), 249],
          [pressOf("Enter"), 1],
          [pressOf("t"), 1],
        ]),
      ).toStrictEqual(["typed", "typed", "other", "waits"]);
    }),
  );
});

test("once something's typed on, Enter is typed on too, and so is what's typed after it", () => {
  expect(
    heard(0, [
      [pressOf("O"), 400],
      [pressOf("Enter"), 100],
      [pressOf("O"), 100],
      [pressOf("Enter"), 499],
    ]),
  ).toStrictEqual(["waits", "typed", "typed", "typed"]);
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
        [pressOf("b"), 199],
        [press, 300],
        [pressOf("a"), 200],
      ]),
    ).toStrictEqual(["other", "waits", "other", "typed", "other", "over"]);
  }
});
