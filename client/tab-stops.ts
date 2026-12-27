// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect } from "react";
import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  tabIndex: number;
  // A text has neither.
  readonly matches?: (selectors: string) => boolean;
  readonly querySelectorAll?: (selectors: string) => Iterable<PageElement>;
}

declare const document: { querySelector: (selectors: string) => PageElement | null };

declare const CSS: { escape: (identifier: string) => string };

declare const MutationObserver: new (
  changed: (changes: readonly { readonly addedNodes: Iterable<PageElement> }[]) => void,
) => {
  observe: (element: PageElement, options: { childList: true; subtree: true }) => void;
  disconnect: () => void;
};

// What Tab reaches unless it's told not to.
const reached = ["a[href]", "button", "input", "textarea", "[tabindex='0']"]
  .map((element) => `${element}:not([tabindex='-1'])`)
  .join(", ");

function leaveOut(shown: PageElement): void {
  const inside = shown.querySelectorAll?.(reached) ?? [];

  for (const element of shown.matches?.(reached) === true ? [shown, ...inside] : inside) {
    element.tabIndex = -1;
  }
}

// Has Tab reach nothing in the element with the id, as it's shown and as what's in it changes: neither
// what the panel renders, whose keys do what it does, nor what Paseo renders in it, as links and
// code's Copy button in Markdown, which takes no such setting.
export function useNoTabStops(id: string): void {
  useEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

    if (element === null) {
      return () => {};
    }

    const observer = new MutationObserver((changes) => {
      for (const shown of changes.flatMap(({ addedNodes }) => [...addedNodes])) {
        leaveOut(shown);
      }
    });

    leaveOut(element);
    observer.observe(element, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
    };
  }, [id]);
}
