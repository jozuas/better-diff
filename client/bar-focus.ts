// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  closest: (selectors: string) => PageElement | null;
}

type FocusListener = (event: { readonly target: PageElement }) => void;

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  addEventListener: (type: "focusin", listener: FocusListener, capture: true) => void;
  removeEventListener: (type: "focusin", listener: FocusListener, capture: true) => void;
};

declare const CSS: { escape: (identifier: string) => string };

// Marks what's in a bar but has focus of its own, as the replies pending in a thread do.
export const ownFocus = { ownFocus: "true" } as const;

// Whether focus is in a bar, on the bar itself or on one of its buttons, and what the bar hears
// focus come and go with.
interface BarFocus {
  focused: boolean;
  handlers: {
    onFocus: () => void;
    onBlur: () => void;
  };
}

// The focus of the bar with the id. A browser doesn't say that focus has left what's gone from the
// page with it, as a button that's no longer in the bar, so it's out of the bar too once it comes to
// anything else.
export function useBarFocus(id: string): BarFocus {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused || Platform.OS !== "web") {
      return () => {};
    }

    const bar = `#${CSS.escape(id)}`;

    function listen({ target }: Parameters<FocusListener>[0]): void {
      if (target.closest(`${bar}, [data-own-focus]`) !== document.querySelector(bar)) {
        setFocused(false);
      }
    }

    document.addEventListener("focusin", listen, true);

    return () => {
      document.removeEventListener("focusin", listen, true);
    };
  }, [focused, id]);

  return {
    focused,
    handlers: {
      onFocus: () => {
        setFocused(true);
      },
      onBlur: () => {
        setFocused(false);
      },
    },
  };
}

// Calls `changed` once what the bar is of changes, by its name, with focus in the bar.
export function useChangedInFocus(focused: boolean, name: string, changed: () => void): void {
  const named = useRef(name);

  useLayoutEffect(() => {
    if (named.current !== name) {
      named.current = name;

      if (focused) {
        changed();
      }
    }
  });
}
