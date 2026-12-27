import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { boxFocus, caretLeft, typedInto } from "./box-focus";
import type { BoxFocus, Caret } from "./box-focus";

type UnderLine = Parameters<BoxFocus["enter"]>[0];

const at: Caret = { start: 4, end: 4 };
const typing = { caret: at, isAway: false };
const card = { caret: undefined, isAway: false };

const draft: UnderLine = { key: "draft", id: "draft" };
const comment: UnderLine = { key: 3, id: "comment" };
const thread: UnderLine = { key: "thread:t1", id: "thread" };

const { unfocused } = { unfocused: undefined };

function stateOf(box: BoxFocus) {
  return { shown: box.isShown(), held: box.isHeld(), lost: box.lost(), caret: box.caret() };
}

const none = { shown: false, held: false, lost: undefined, caret: undefined };
const inside = { ...none, shown: true, held: true };
const lost = { ...none, held: true, lost: { key: "draft", ...typing }, caret: at };

test("focus is held while it's in the box of what's being written, and as the box goes with it, until it's in it again, with the caret where it was", () => {
  const box = boxFocus();

  expect(stateOf(box)).toStrictEqual(none);

  box.shows();
  expect(stateOf(box)).toStrictEqual({ ...none, shown: true });

  box.enter(draft);
  expect(stateOf(box)).toStrictEqual(inside);

  box.goes(draft, typing);
  expect(stateOf(box)).toStrictEqual(lost);

  box.shows();
  box.enter({ ...draft, id: "again" });
  expect(stateOf(box)).toStrictEqual(inside);
});

test("focus isn't lost as the box goes once it's been left, or where it never was, or as the box didn't have it", () => {
  const box = boxFocus();

  box.shows();
  box.goes(draft, typing);
  expect(stateOf(box)).toStrictEqual(none);

  box.enter(draft);
  box.leave();
  box.goes(draft, typing);
  expect(stateOf(box)).toStrictEqual(none);

  box.enter(draft);
  box.goes(draft, unfocused);
  expect(stateOf(box)).toStrictEqual(none);
});

test("focus that's lost stays so as another of the box shows and goes without it, until it's given up", () => {
  const box = boxFocus();

  box.enter(draft);
  box.goes(draft, typing);
  box.shows();
  box.goes({ ...draft, id: "another" }, unfocused);
  expect(stateOf(box)).toStrictEqual(lost);

  box.leave();
  expect(stateOf(box)).toStrictEqual(none);
});

test.each([
  ["a comment", comment],
  ["a thread", thread],
])(
  "focus is held on %s, and lost as it goes with it, but not as any other does, though what's being written shows",
  (_, on) => {
    const box = boxFocus();

    box.shows();
    box.enter(on);
    box.goes({ ...on, id: "another" }, card);
    expect(stateOf(box)).toStrictEqual(inside);

    box.goes(on, { ...card, isAway: true });
    expect(stateOf(box)).toStrictEqual({
      ...inside,
      lost: { key: on.key, caret: undefined, isAway: true },
    });
  },
);

test("having something else opened leaves a comment, or getting back to it, and not what's being written", () => {
  const box = boxFocus();

  box.opens();
  expect(box.isHeld()).toBe(false);

  box.enter(comment);
  box.opens();
  expect(box.isHeld()).toBe(false);

  box.enter(comment);
  box.goes(comment, card);
  box.opens();
  expect(stateOf(box)).toStrictEqual(none);

  box.enter(draft);
  box.opens();
  expect(box.isHeld()).toBe(true);

  box.goes(draft, typing);
  box.opens();
  expect(stateOf(box)).toStrictEqual(lost);
});

test("what's typed while focus is lost moves the caret, and none otherwise", () => {
  const box = boxFocus();

  box.enter(draft);
  box.moves(at);
  expect(box.lost()).toBeUndefined();

  box.goes(draft, typing);
  box.moves({ start: 5, end: 5 });
  expect(box.lost()).toStrictEqual({ key: "draft", ...typing, caret: { start: 5, end: 5 } });
});

test("what hears of it does each time it changes, and no more once it's stopped", () => {
  const box = boxFocus();
  const listener = vi.fn<() => void>();
  const stop = box.subscribe(listener);

  box.shows();
  box.enter(draft);
  expect(listener).toHaveBeenCalledTimes(2);

  stop();
  box.leave();
  expect(listener).toHaveBeenCalledTimes(2);
});

const written = fc.string({ unit: "binary", maxLength: 6 });

test("the caret stays before what it was before as the start of the text goes, and is at the start of what's left where it was in that", () => {
  fc.assert(
    fc.property(written, written, fc.nat(10), fc.nat(10), (gone, left, back, more) => {
      const text = `${gone}${left}`;
      const end = Math.max(0, text.length - back);
      const start = Math.max(0, end - more);
      const caret = caretLeft(text, { start, end }, left);

      expect(left.slice(caret?.start)).toBe(text.slice(Math.max(start, gone.length)));
      expect(left.slice(caret?.end)).toBe(text.slice(Math.max(end, gone.length)));
    }),
  );
});

test("the caret isn't known in a text that isn't the end of what it was in", () => {
  expect(caretLeft("Hm", at, "Another")).toBeUndefined();
});

// What a text box holds once the keys are pressed in it, with the caret, as a list of characters does.
function modelled(characters: string[], caret: number, keys: readonly string[]) {
  const text = [...characters];
  let index = caret;

  for (const key of keys) {
    const isBack = key === "Backspace";
    const from = isBack ? Math.max(0, index - 1) : index;

    text.splice(from, index - from, ...(isBack ? [] : [key]));
    index = isBack ? from : index + 1;
  }

  return { text: text.join(""), caret: text.slice(0, index).join("").length };
}

type Typed = NonNullable<ReturnType<typeof typedInto>>;

function pressedIn(now: Typed, key: string): Typed {
  return typedInto(now.text, now.caret, key) ?? now;
}

const character = fc.constantFrom("a", " ", "\n", "\r", "\t", "é", "😀");
const key = fc.constantFrom("a", " ", "é", "😀", "Backspace");

test("keys typed into what's written type what they'd type in its box, whatever's in it", () => {
  fc.assert(
    fc.property(
      fc.array(character, { maxLength: 6 }),
      fc.nat(6),
      fc.array(key, { maxLength: 6 }),
      (characters, picked, keys) => {
        const from = Math.min(picked, characters.length);
        const start = characters.slice(0, from).join("").length;
        let now = { text: characters.join(""), caret: { start, end: start } };

        for (const pressed of keys) {
          now = pressedIn(now, pressed);
        }

        const expected = modelled(characters, from, keys);

        expect(now).toStrictEqual({
          text: expected.text,
          caret: { start: expected.caret, end: expected.caret },
        });
      },
    ),
  );
});

test("a key typed over what's selected takes its place, Backspace takes it away, and keys that type nothing do nothing", () => {
  const selected = { start: 1, end: 3 };

  expect(typedInto("abcd", selected, "x")).toStrictEqual({
    text: "axd",
    caret: { start: 2, end: 2 },
  });
  expect(typedInto("abcd", selected, "Backspace")).toStrictEqual({
    text: "ad",
    caret: { start: 1, end: 1 },
  });
  expect(
    ["Enter", "Escape", "Shift", "ArrowLeft"].map((each) => typedInto("abcd", at, each)),
  ).toStrictEqual([undefined, undefined, undefined, undefined]);
});
