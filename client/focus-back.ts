// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { KeyboardFocus } from "./focus";
import { entersOnList } from "./focus-requests";
import type { FocusRequests } from "./focus-requests";
import { focusedElement, returnerTo } from "./focus-return";
import type { Open } from "./groups";
import { useListener } from "./keyboard";
import { isShown } from "./shown";
import { keepsFocus, rectOf, useResized } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  tabIndex: number;
  matches: (selectors: string) => boolean;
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

// Calls the latest listener each time Paseo shows the panel with the id again, having hidden it, as
// for another tab or another workspace.
function useShownAgain(panel: string, listener: () => void): void {
  const hidden = useRef(false);

  useResized(panel, true, () => {
    const shows = isShown(rectOf(panel));

    if (hidden.current && shows) {
      listener();
    }

    hidden.current = !shows;
  });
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

// Moves focus to what's open in the sidebar's tab that shows, or with nothing open, to the tab
// itself, and without tabs nowhere, once the changes are first listed in the panel with the id,
// unless focus is in a text field then, as in a message being written, already in the panel, or in
// what's been opened over it since, as the review is, as once Better Diff opens, and each time Paseo's
// command center asks for the workspace's panel, once it shows. Where the panel only then waits to
// know what to open, focus goes on to that once it has `landed` on something, and to what it opens in
// place of that, if it's still where it went last.
export function useFocusOnOpen(
  requests: FocusRequests,
  { workspace, panel }: { workspace: string; panel: string },
  focus: KeyboardFocus,
  { listed, landed }: { listed: boolean; landed: Open | undefined },
): void {
  const entered = useRef<ReturnType<typeof focusedElement>>(null);

  useEffect(() => {
    function enter(): void {
      focus.toSidebar("openOnly");
    }

    if (!listed) {
      return () => {};
    }

    if (entersOnList(requests.take(workspace), keepsFocus(panel))) {
      enter();
      entered.current = focusedElement();
    }

    return requests.subscribe(workspace, () => {
      setTimeout(enter, 0);
    });
  }, [requests, workspace, panel, focus, listed]);

  useEffect(() => {
    if (landed && entered.current !== null && entered.current === focusedElement()) {
      focus.toSidebar("openOnly");
      entered.current = focusedElement();
    }
  }, [focus, landed]);
}
