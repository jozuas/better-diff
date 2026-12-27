// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { KeyboardFocus } from "./focus";
import { returnerTo } from "./focus-return";
import { useListener } from "./keyboard";
import { isShown } from "./shown";
import { keepsFocus, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  getBoundingClientRect: () => { readonly width: number; readonly height: number };
}

declare const document: { querySelector: (selectors: string) => PageElement | null };

declare const CSS: { escape: (identifier: string) => string };

declare const ResizeObserver: new (changed: () => void) => {
  observe: (element: PageElement) => void;
  disconnect: () => void;
};

// Calls the latest listener each time Paseo shows the panel with the id again, having hidden it, as
// for another tab or another workspace.
function useShownAgain(panel: string, listener: () => void): void {
  const latest = useLatest(listener);

  useEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(panel)}`) : null;

    if (element === null) {
      return () => {};
    }

    let hidden = false;

    const observer = new ResizeObserver(() => {
      const shows = isShown(element.getBoundingClientRect());

      if (hidden && shows) {
        latest.current();
      }

      hidden = !shows;
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [panel, latest]);
}

// Moves focus back where it last was in the panel with the id, with the lines selected then, once
// Paseo shows the panel again, so that keys act there again: or once that's gone, to what's open in
// the sidebar, as it moves there as the panel opens, where it wasn't in the panel yet. Not from where
// the panel leaves focus as it opens, as in a message being written.
export function useFocusWhenShown(panel: string, focus: KeyboardFocus): void {
  const returnFocus = useRef(() => {
    focus.toSidebar("openOnly");
  });

  useListener(panel, "focusout", ({ target, relatedTarget }) => {
    const stays = (relatedTarget?.closest?.(`#${CSS.escape(panel)}`) ?? null) !== null;

    if (!stays) {
      returnFocus.current = returnerTo(target, () => {
        focus.toSidebar("fallback");
      });
    }
  });

  useShownAgain(panel, () => {
    // Once Paseo has moved focus where it moves it.
    setTimeout(() => {
      if (!keepsFocus(panel)) {
        returnFocus.current();
      }
    }, 0);
  });
}
