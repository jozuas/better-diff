// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useContext, useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { Controls } from "./actions";
import { BoxFocusContext } from "./box-focus";
import type { KeyboardFocus } from "./focus";
import { fallsBack } from "./focus-held";
import { focusedElement } from "./focus-return";
import { takesText } from "./key-events";
import { useListener } from "./keyboard";
import type { PageTarget } from "./keyboard";
import { moveOnFrom } from "./moving-on";
import { ignoreTypedOn } from "./typed-keys";
import { nothingFocused, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  readonly isConnected: boolean;
}

declare const document: { querySelector: (selectors: string) => PageElement | null };

declare const CSS: { escape: (identifier: string) => string };

declare const MutationObserver: new (changed: () => void) => {
  observe: (element: PageElement, options: { childList: true; subtree: true }) => void;
  disconnect: () => void;
};

// Calls `changed` once what's in the element changes, as elements are added to it or taken out,
// until what's returned is disconnected.
function observing(element: PageElement, changed: () => void) {
  const observer = new MutationObserver(changed);

  observer.observe(element, { childList: true, subtree: true });

  return observer;
}

// Moves focus to what's open in the sidebar's tab that shows, as an arrow pressed where keys act on
// nothing does, or while the sidebar is hidden, to its button, once what it was last on in the panel
// with the id is gone from the page, leaving it nowhere, as once the row it was on is, or the
// sidebar hides with focus in it, so that keys still act in the panel, or where what's gone has it
// move on, as from a comment to its lines, there. What's typed on as a text field goes so does nothing,
// until whoever types it pauses. Not once focus has moved on from there itself, as to the rest of Paseo,
// nor while an action runs or focus waits to move on, as back into a box under a line, which moves it on
// in place of that, as fallsBack has it. A key that acts does nothing right after, as it was meant for
// what's gone. A browser may not tell of focus leaving what's taken off the page, so changes to what's in
// the panel are watched too.
export function useFocusFallback(id: string, focus: KeyboardFocus, controls: Controls): void {
  const last = useRef<PageTarget>(undefined);
  const box = useContext(BoxFocusContext);

  const fallBack = useLatest(() => {
    const lost =
      last.current !== undefined &&
      fallsBack({
        gone: last.current.isConnected === false,
        unfocused: nothingFocused(),
        busy: controls.state().busy,
        waiting: focus.waiting() || box.lost() !== undefined,
      });

    if (lost) {
      const gone = last.current ?? null;

      last.current = undefined;

      if (takesText(gone)) {
        ignoreTypedOn({ typing: true });
      }

      if (!moveOnFrom(gone, focusedElement)) {
        focus.toSidebar("fallback");
      }

      controls.onChanged();
    }
  });

  // What focus moves to under a line says so itself, after this.
  useListener(id, "focusin", ({ target }) => {
    last.current = target ?? undefined;

    if (box.isHeld()) {
      box.leave();
    }
  });
  useListener(id, "focusout", ({ target, relatedTarget }) => {
    if (relatedTarget !== null) {
      last.current = undefined;

      return;
    }

    // Once what took it off the page has, if it was, rather than focus leaving it for nothing that
    // takes it, as with a click on the rest of the page, or the window losing focus.
    setTimeout(() => {
      if (last.current === target && target.isConnected === true) {
        last.current = undefined;
      }

      fallBack.current();
    }, 0);
  });

  // Once getting focus back into the box that had it is given up, and what opens then in place of what
  // had the box shows, as it's what's open that focus moves to.
  useEffect(
    () =>
      box.subscribe(() => {
        setTimeout(() => {
          fallBack.current();
        }, 0);
      }),
    [box, fallBack],
  );

  useEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

    const observer =
      element === null
        ? undefined
        : observing(element, () => {
            fallBack.current();
          });

    return () => {
      observer?.disconnect();
    };
  }, [id, fallBack]);
}
