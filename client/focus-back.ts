// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { KeyboardFocus } from "./focus";
import { focusedElement, returnerTo } from "./focus-return";
import { useListener } from "./keyboard";
import { isShown } from "./shown";
import { keepsFocus, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  tabIndex: number;
  matches: (selectors: string) => boolean;
  getBoundingClientRect: () => { readonly width: number; readonly height: number };
}

interface PageKeyEvent {
  readonly key: string;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  addEventListener: (
    type: "keydown",
    listener: (event: PageKeyEvent) => void,
    capture: true,
  ) => void;
  removeEventListener: (
    type: "keydown",
    listener: (event: PageKeyEvent) => void,
    capture: true,
  ) => void;
};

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

// Calls the latest listener as Tab, or Shift+Tab, moves focus to the element itself with the id, rather
// than a press of the pointer on it, or the panel.
function useTabbedTo(id: string, listener: () => void): void {
  const tabbing = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "web") {
      return () => {};
    }

    function press({ key }: PageKeyEvent): void {
      if (key === "Tab") {
        tabbing.current = true;
        // Once the browser has moved focus, as it does before anything else runs.
        setTimeout(() => {
          tabbing.current = false;
        }, 0);
      }
    }

    document.addEventListener("keydown", press, true);

    return () => {
      document.removeEventListener("keydown", press, true);
    };
  }, []);

  useListener(id, "focusin", (_event, own) => {
    if (own && tabbing.current) {
      listener();
    }
  });
}

// Has Tab stop once at the panel with the id, on its way through the page, either way: at the panel
// itself while focus is elsewhere, and from within it at nothing more of the panel's.
function useOneTabStop(panel: string): void {
  function stopAt(tabIndex: number): void {
    const element = document.querySelector(`#${CSS.escape(panel)}`);

    if (element !== null) {
      element.tabIndex = tabIndex;
    }
  }

  useEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(panel)}`) : null;

    if (element?.matches(":focus-within") === false) {
      element.tabIndex = 0;
    }
  }, [panel]);

  useListener(panel, "focusin", () => {
    stopAt(-1);
  });
  useListener(panel, "focusout", () => {
    stopAt(0);
  });
}

// Moves focus back where it last was in the panel with the id, with the lines selected then, once
// Paseo shows the panel again, or Tab comes to it, so that keys act there again: or once that's gone,
// to what's open in the sidebar, as it moves there as the panel opens, where it wasn't in the panel
// yet. As Paseo shows it, not from where the panel leaves focus as it opens, as in a message being
// written.
export function useFocusBack(panel: string, focus: KeyboardFocus): void {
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

  useOneTabStop(panel);
  useTabbedTo(panel, () => {
    // Once everything has heard of focus coming to the panel.
    setTimeout(() => {
      if (focusedElement() === document.querySelector(`#${CSS.escape(panel)}`)) {
        returnFocus.current();
      }
    }, 0);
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
