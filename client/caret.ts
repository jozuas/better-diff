// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useLayoutEffect } from "react";
import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageTextArea {
  readonly value: string;
  setSelectionRange: (start: number, end: number) => void;
}

declare const document: { querySelector: (selectors: string) => PageTextArea | null };

declare const CSS: { escape: (identifier: string) => string };

// Has the caret of the text box in the element with the id start at the end of what it's shown with,
// rather than at its start, where a browser puts it.
export function useCaretAtEnd(id: string): void {
  useLayoutEffect(() => {
    const box =
      Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)} textarea`) : null;

    box?.setSelectionRange(box.value.length, box.value.length);
  }, [id]);
}
