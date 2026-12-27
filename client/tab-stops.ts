// Stryker disable all: this module imports react-native, which Vitest can't load.
import { createContext, useEffect } from "react";
import { Platform } from "react-native";

import { steppedTo, tabbedTo } from "./tabbing";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  tabIndex: number;
  focus: () => void;
  // A text has neither.
  readonly matches?: (selectors: string) => boolean;
  readonly querySelectorAll?: (selectors: string) => Iterable<PageElement>;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  readonly activeElement: PageElement | null;
};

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

// Whether Tab reaches the buttons there, as in what's open over the page, whose keys don't do all that
// its buttons do.
export const TabStopsContext = createContext(false);

// All that's in the element with the id, in its order.
function elementsIn(id: string): PageElement[] {
  const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

  return [...(element?.querySelectorAll?.("*") ?? [])];
}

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

// What can't be pressed now, which Tab passes over.
const disabled = ":disabled, [aria-disabled='true']";

function isStop(element: PageElement): boolean {
  return element.matches?.(reached) === true && !element.matches(disabled);
}

// Moves focus from where it is to what Tab reaches after it in the element with the id, 1, or before it,
// -1, and round from the last to the first and back.
export function focusRound(id: string, by: 1 | -1): void {
  tabbedTo(elementsIn(id), isStop, document.activeElement, by)?.focus();
}

// Moves focus from what has it to what Tab reaches before that in the element with the id, -1, or after
// it, 1, and says whether it reaches anything there.
export function focusStep(id: string, by: 1 | -1): boolean {
  const { activeElement } = document;
  const next = activeElement === null ? null : steppedTo(elementsIn(id), isStop, activeElement, by);

  next?.focus();

  return next !== undefined;
}

// Moves focus to the last thing Tab reaches in the element with the id, if it reaches any.
export function focusLastStop(id: string): void {
  elementsIn(id).findLast(isStop)?.focus();
}
