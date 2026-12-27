import { expect, test } from "vitest";

import { moveOnFrom, movesOnWith } from "./moving-on";
import type { Contained } from "./moving-on";

// A page whose focus moves to the elements, with what a thread, a comment in it, and a button in that
// are gone from.
function page() {
  const thread: Contained = { parentElement: null };
  const comment: Contained = { parentElement: thread };
  const button: Contained = { parentElement: comment };
  let focused: Contained | null = null;

  return {
    thread,
    comment,
    button,
    focused: () => focused,
    to: (element: Contained | null) => () => {
      focused = element;
    },
  };
}

test("focus moves on from what's gone as the innermost of what it was in that moves it has it move", () => {
  const { thread, comment, button, focused, to } = page();
  const lines: Contained = { parentElement: null };
  const elsewhere: Contained = { parentElement: null };

  movesOnWith(thread, to(elsewhere));

  expect(moveOnFrom(button, focused)).toBe(true);
  expect(focused()).toBe(elsewhere);

  movesOnWith(comment, to(lines));

  expect(moveOnFrom(comment, focused)).toBe(true);
  expect(focused()).toBe(lines);
});

test("where the innermost moves focus nowhere, it moves on as what that was in has it", () => {
  const { thread, comment, button, focused, to } = page();
  const lines: Contained = { parentElement: null };

  movesOnWith(comment, () => {});
  movesOnWith(thread, to(lines));

  expect(moveOnFrom(button, focused)).toBe(true);
  expect(focused()).toBe(lines);
});

test("focus stays where it is once what's gone, or nothing, moves it nowhere", () => {
  const { button, comment, focused } = page();

  movesOnWith(comment, () => {});

  expect([moveOnFrom(button, focused), moveOnFrom(null, focused)]).toStrictEqual([false, false]);
});
