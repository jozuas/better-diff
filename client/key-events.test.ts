import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  atRest,
  caretAtEnd,
  caretAtStart,
  handled,
  heard,
  isHeldEnter,
  restMark,
  scrollsView,
  startsText,
  takesText,
} from "./key-events";
import type { KeyEvent } from "./key-events";
import type { Place } from "./keymap";

const plain = {
  code: "",
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  repeat: false,
  defaultPrevented: false,
  target: { tagName: "DIV", isContentEditable: false },
};

function keyed(key: string, change: Partial<KeyEvent> = {}): KeyEvent {
  return { ...plain, key, ...change };
}

const places: Place[] = [
  "row",
  "heading",
  "commit",
  "bar",
  "lines",
  "menu",
  "panel",
  "nowhere",
  "question",
];

// Elements that take text typed in them, as the page has them.
const textFields = [
  { tagName: "INPUT" },
  { tagName: "TEXTAREA" },
  { tagName: "SELECT" },
  { tagName: "DIV", isContentEditable: true },
];

test("a key gives the command it does in the place", () => {
  expect([
    heard("bar", keyed("Enter"), false),
    heard("panel", keyed("/"), false),
    heard("filter", keyed("Escape"), false),
    heard("question", keyed("Escape"), false),
    heard("commit", keyed("Escape"), false),
    heard("panel", keyed("b"), false),
  ]).toStrictEqual(["stage", "filter", "clear", "cancel", "none", "base"]);
  expect(heard("bar", keyed("x"), false)).toBeUndefined();
});

test("a key held down whose command runs once is held, and one whose command runs again isn't", () => {
  expect(heard("bar", keyed("Backspace", { repeat: true }), false)).toBe("held");
  expect(heard("bar", keyed("ArrowDown", { repeat: true }), false)).toBe("down");
  expect([
    heard("message", keyed("Enter", { repeat: true }), false),
    heard("verdict", keyed("Enter", { repeat: true }), false),
    heard("verdict", keyed("ArrowRight", { repeat: true }), false),
    heard("verdict", keyed("ArrowLeft", { repeat: true }), false),
  ]).toStrictEqual(["held", "held", "held", "held"]);
});

test("holding Enter down is told apart from other keys, from its first press, and from Shift+Enter, which goes on typing new lines", () => {
  expect([
    isHeldEnter(keyed("Enter", { repeat: true })),
    isHeldEnter(keyed("Enter")),
    isHeldEnter(keyed("Enter", { repeat: true, shiftKey: true })),
    isHeldEnter(keyed("ArrowDown", { repeat: true })),
  ]).toStrictEqual([true, false, false, false]);
});

test("keys typed into a text field give no command, but in the filter, the find bar, a picker of the base or the head, the review's message, and the note to an agent", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...places),
      fc.constantFrom(...textFields),
      fc.constantFrom("w", "/", "Escape", "Enter", "ArrowDown", "e", "b", "h", "r"),
      (place, target, key) => {
        expect(heard(place, keyed(key, { target }), false)).toBeUndefined();
      },
    ),
  );

  const input = { target: { tagName: "INPUT" } };

  expect([
    heard("filter", keyed("Enter", input), false),
    heard("find", keyed("Enter", input), false),
    heard("picker", keyed("ArrowDown", input), false),
    heard("picker", keyed("ArrowUp", input), false),
    heard("message", keyed("ArrowDown", input), false),
    heard("sendNote", keyed("ArrowDown", input), false),
    heard("message", keyed("Enter", input), false),
  ]).toStrictEqual(["first", "next", "down", "up", "intoList", "down", "submit"]);
});

test("a key with Cmd or Ctrl, which types nothing, gives its command in a text field too", () => {
  const input = { target: { tagName: "INPUT" } };

  expect([
    heard("panel", keyed("f", { ...input, metaKey: true }), true),
    heard("panel", keyed("f", { ...input, ctrlKey: true }), false),
    heard("panel", keyed("f", input), true),
    heard("review", keyed("Enter", { ...input, metaKey: true }), true),
    heard("review", keyed("Enter", { ...input, ctrlKey: true }), false),
    heard("review", keyed("Enter", input), false),
  ]).toStrictEqual(["find", "find", undefined, "submit", "submit", undefined]);
});

test("the find bar's keys give their commands as they are on a Mac, or elsewhere", () => {
  expect([
    heard("panel", keyed("g", { metaKey: true }), true),
    heard("panel", keyed("g", { ctrlKey: true }), false),
    heard("panel", keyed("F3"), false),
    heard("panel", keyed("F3"), true),
  ]).toStrictEqual(["findNext", undefined, "findNext", undefined]);
});

test("a key pressed with nothing as its target, or in an element that isn't a text field, gives its command", () => {
  expect(heard("panel", keyed("/", { target: null }), false)).toBe("filter");
  expect(heard("panel", keyed("/", { target: {} }), false)).toBe("filter");
});

test("a key something inside the element handled gives no command", () => {
  fc.assert(
    fc.property(fc.constantFrom(...places, "filter" as const), (place) => {
      expect(heard(place, keyed("ArrowDown", { defaultPrevented: true }), false)).toBeUndefined();
    }),
  );
});

test.each(textFields)("%o takes text typed in it", (element) => {
  expect(takesText(element)).toBe(true);
});

test.each([
  null,
  {},
  { tagName: "DIV" },
  { tagName: "BUTTON", isContentEditable: false },
  { isContentEditable: false },
])("%o takes no text typed in it", (element) => {
  expect(takesText(element)).toBe(false);
});

const typing = fc.oneof(
  fc.constantFrom("a", "Z", "?", "é", "か", "😀", "Dead", "Process"),
  fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 1 }).filter((key) => key !== " "),
);

const pressable = [
  { tagName: "BUTTON" },
  { tagName: "DIV", getAttribute: (name: string) => (name === "role" ? "menuitem" : null) },
];

test("a key that types a character, or part of one, starts text with focus on anything that takes none", () => {
  fc.assert(
    fc.property(typing, fc.constantFrom(null, plain.target, ...pressable), (key, target) => {
      expect(startsText(keyed(key, { target }))).toBe(true);
      expect(startsText(keyed(key, { target, shiftKey: true }))).toBe(true);
    }),
  );
});

test("a key typed into a text field, or with ⌘, Ctrl or Alt, starts none, nor does one that types nothing", () => {
  fc.assert(
    fc.property(typing, (key) => {
      expect(textFields.map((target) => startsText(keyed(key, { target })))).toStrictEqual(
        textFields.map(() => false),
      );
      expect([
        startsText(keyed(key, { metaKey: true })),
        startsText(keyed(key, { ctrlKey: true })),
        startsText(keyed(key, { altKey: true })),
      ]).toStrictEqual([false, false, false]);
    }),
  );
  expect(
    ["Enter", "Backspace", "Tab", "Shift", "ArrowDown", "F1"].map((key) => startsText(keyed(key))),
  ).toStrictEqual([false, false, false, false, false, false]);
});

test("a space starts text but on what it presses, a button or a menu's item", () => {
  const heading = { tagName: "DIV", getAttribute: () => "group" };

  expect(
    [null, plain.target, heading, ...pressable].map((target) => startsText(keyed(" ", { target }))),
  ).toStrictEqual([true, true, true, false, false]);
});

test("the keys the browser scrolls a view by scroll it, as do those that show another match, but a space that presses what has focus", () => {
  const button = { target: { tagName: "BUTTON" } };

  expect(
    [
      keyed(" "),
      keyed(" ", { shiftKey: true }),
      keyed("PageDown", button),
      keyed("PageUp"),
      keyed("Home"),
      keyed("End"),
      keyed("F3"),
      keyed("F3", { shiftKey: true }),
    ].map((event) => scrollsView(event, false)),
  ).toStrictEqual(Array.from({ length: 8 }, () => true));
  expect(
    [
      keyed(" ", button),
      keyed("End", { ctrlKey: true }),
      keyed("ArrowDown"),
      keyed("m"),
      keyed("/"),
    ].map((event) => scrollsView(event, false)),
  ).toStrictEqual([false, false, false, false, false]);
});

test("a key held down is handled without running its command, and one that gives none isn't", () => {
  const run: string[] = [];

  function running(command: string): boolean {
    run.push(command);

    return true;
  }

  expect(handled("held", running)).toBe(true);
  expect(handled(undefined, running)).toBe(false);
  expect(run).toStrictEqual([]);
});

test("a key that gives a command is handled once what runs it says it did something with it", () => {
  const run: string[] = [];

  expect(
    handled("stage", (command) => {
      run.push(command);

      return true;
    }),
  ).toBe(true);
  expect(handled("stage", () => false)).toBe(false);
  expect(run).toStrictEqual(["stage"]);
});

test("focus is nowhere keys act on while it's on the panel itself, or on a view of it that scrolls, and not on anything else in it", () => {
  expect([
    atRest({ tagName: "DIV" }, true),
    atRest(null, true),
    atRest({ tagName: "DIV", dataset: { rest: "view" } }, false),
    atRest({ tagName: "DIV", dataset: restMark }, false),
  ]).toStrictEqual([true, true, true, true]);
  expect([
    atRest({ tagName: "DIV", dataset: { hunk: "0 1" } }, false),
    atRest({ tagName: "BUTTON" }, false),
    atRest(null, false),
  ]).toStrictEqual([false, false, false]);
});

test("the caret is at the end of what's typed in a text field only with nothing after it, selected or not", () => {
  fc.assert(
    fc.property(fc.string({ unit: "grapheme" }), fc.nat(5), (value, after) => {
      const selectionStart = Math.max(0, value.length - after);

      expect(caretAtEnd({ value, selectionStart })).toBe(value.slice(selectionStart) === "");
    }),
  );
});

test("nothing that isn't a text field has a caret", () => {
  expect(caretAtEnd(null)).toBe(false);
  expect(caretAtEnd({ tagName: "DIV" })).toBe(false);
  expect(caretAtEnd({ value: "", selectionStart: null })).toBe(false);
  expect(caretAtStart(null)).toBe(false);
  expect(caretAtStart({ value: "", selectionEnd: null })).toBe(false);
});

test("the caret is at the start of a text field only before all of it, with nothing selected", () => {
  expect(
    [0, 1, 2].map((selectionEnd) => caretAtStart({ value: "ab", selectionStart: 0, selectionEnd })),
  ).toStrictEqual([true, false, false]);
});
