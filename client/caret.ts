// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useLayoutEffect, useRef } from "react";
import { Platform } from "react-native";

import { caretLeft } from "./box-focus";
import type { Caret } from "./box-focus";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageTextArea {
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  setSelectionRange: (start: number, end: number) => void;
  focus: (options: { preventScroll: true }) => void;
}

declare const document: {
  querySelector: (selectors: string) => PageTextArea | null;
  readonly activeElement: object | null;
};

declare const CSS: { escape: (identifier: string) => string };

// The text box in the element with the id.
function boxIn(id: string): PageTextArea | null {
  return Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)} textarea`) : null;
}

// Moves focus to the text box in the element with the id, whose own is given, without scrolling the view
// to have it in its middle, as a browser may.
export function focusText(id: string, input: { focus: () => void } | null): void {
  const box = boxIn(id);

  if (box === null) {
    input?.focus();
  } else {
    box.focus({ preventScroll: true });
  }
}

// Puts the caret of the text box in the element with the id where it's to be, or at its end.
export function putCaret(id: string, caret?: Caret): void {
  const box = boxIn(id);
  const { start, end } = caret ?? { start: box?.value.length ?? 0, end: box?.value.length ?? 0 };

  box?.setSelectionRange(start, end);
}

// Where the caret is in the text box in the element with the id, while that has focus.
export function caretIn(id: string): Caret | undefined {
  const box = boxIn(id);

  return box === null || document.activeElement !== box
    ? undefined
    : { start: box.selectionStart, end: box.selectionEnd };
}

// Has the caret of the text box in the element with the id start at the end of what it's shown with,
// rather than at its start, where a browser puts it.
export function useCaretAtEnd(id: string): void {
  useLayoutEffect(() => {
    putCaret(id);
  }, [id]);
}

// What a text box tells of itself, for its caret to be kept.
interface CaretKept {
  onTyped: (text: string) => void;
  onCaret: (caret: Caret) => void;
}

// Has the caret of the text box in the element with the id stay where it is in what's left of its text, as
// the start of that is taken out other than by whoever types in it, which a browser moves it from.
export function useCaretKept(id: string, text: string): CaretKept {
  const last = useRef({ text, caret: { start: 0, end: 0 } });
  const typed = useRef(text);

  useLayoutEffect(() => {
    const { text: before, caret } = last.current;
    const left = text === typed.current ? undefined : caretLeft(before, caret, text);

    if (left !== undefined && caretIn(id) !== undefined) {
      putCaret(id, left);
    }
  }, [id, text]);

  return {
    onTyped: (now) => {
      typed.current = now;
    },
    onCaret: (caret) => {
      last.current = { text, caret };
    },
  };
}
