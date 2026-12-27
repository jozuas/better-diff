// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useLayoutEffect } from "react";
import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageStyleElement {
  textContent: string | null;
  remove: () => void;
}

declare const document: {
  createElement: (tagName: "style") => PageStyleElement;
  readonly head: { append: (element: PageStyleElement) => void };
};

declare const CSS: { escape: (identifier: string) => string };

// Has the page's styles have the rule, for what React Native's haven't. Nothing while it's undefined.
function useStyleRule(rule: string | undefined): void {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || rule === undefined) {
      return () => {};
    }

    const style = document.createElement("style");

    style.textContent = rule;
    document.head.append(style);

    return () => {
      style.remove();
    };
  }, [rule]);
}

// Has the text selected in the element with the id highlighted in the colour, rather than in the
// browser's own, which suits no theme in particular. React Native's styles have no ::selection.
// Nothing while the colour is undefined.
export function useSelectionColor(id: string, color: string | undefined): void {
  useStyleRule(
    color === undefined
      ? undefined
      : `#${CSS.escape(id)} ::selection { background-color: ${color}; }`,
  );
}

// While `leaves`, has a selection in the element with the id `container` leave out what's in the
// elements in it, by their selectors, so that it's neither highlighted nor copied, but for in one the
// pointer is pressed in, as it selects its own text.
export function useLeftOutOfSelection(container: string, elements: string, leaves: boolean): void {
  useStyleRule(
    leaves
      ? `#${CSS.escape(container)} ${elements}:not(:active) :not(input, textarea) { user-select: none !important; }`
      : undefined,
  );
}
