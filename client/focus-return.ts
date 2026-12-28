// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";

import type { ReviewComment } from "./comments";
import { fileBar, KeyboardFocusContext } from "./focus";
import { takesText } from "./key-events";
import type { Rect } from "./menu";
import { moveOnFrom, movesOnWith } from "./moving-on";
import type { Contained } from "./moving-on";
import type { ListedThread } from "./pull-threads";
import { markedStill, selectionMark, selectionReturner } from "./selection-mark";
import { takenPlace } from "./taken-place";
import { clearSelection } from "./text-selection";
import { isOnPage, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement extends Contained {
  readonly tagName?: string;
  closest?: (selectors: string) => PageElement | null;
  readonly isConnected?: boolean;
  focus?: (options: { preventScroll: boolean }) => void;
  getBoundingClientRect?: () => Rect;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  readonly body: PageElement;
  readonly activeElement: PageElement | null;
};

declare const CSS: { escape: (identifier: string) => string };

// The element with focus, if one has it.
export function focusedElement(): PageElement | null {
  const focused = Platform.OS === "web" ? document.activeElement : null;

  return focused === document.body ? null : focused;
}

// Moves focus to the comment, the thread or the part of an overview that what has it is in, as what has it
// is about to go, or to be moved by what it shows, without scrolling to it.
export function focusAround(): void {
  focusedElement()?.closest?.("[data-visit], [data-part]")?.focus?.({ preventScroll: true });
}

// Moves focus to the element with the id, if there's one, without scrolling to it.
export function focusInPlace(id: string): void {
  document.querySelector(`#${CSS.escape(id)}`)?.focus?.({ preventScroll: true });
}

// Whether focus is on the comment, the reply or the thread with the id, or on what's in it, rather than on
// another inside it, or in a text box.
export function isOnUnderLine(id: string): boolean {
  const focused = focusedElement();

  return (
    !takesText(focused) &&
    focused?.closest?.("[data-visit]") === document.querySelector(`#${CSS.escape(id)}`)
  );
}

// Whether focus is on a button in what has the id that can't be pressed any more, which a browser is about
// to take it from.
export function isOnDisabled(id: string): boolean {
  return Boolean(focusedElement()?.closest?.(`#${CSS.escape(id)} :disabled`));
}

// Where the element with focus is on the page, if one has it.
export function focusedRect(): Rect | undefined {
  return focusedElement()?.getBoundingClientRect?.();
}

// Moves focus back to the element, which had it, without scrolling to it, with the page's text
// selection as it is now, while it's still on the page. Once it's gone, focus moves on from it as
// moveOnFrom has it, or if that moves it nowhere, as `gone` does.
export function returnerTo(element: PageElement | null, gone: () => void): () => void {
  const reselect = selectionReturner();

  return () => {
    if (element?.isConnected === true) {
      element.focus?.({ preventScroll: true });
      reselect();
    } else if (!moveOnFrom(element, focusedElement)) {
      gone();
    }
  };
}

// The element with focus, which the returned function moves focus back to, and the lines selected
// then, which it selects again, while it's still on the page, or else on from there, or if it moves on
// nowhere, to the element with the id `fallback`.
export function focusReturner(fallback: string): () => void {
  return returnerTo(focusedElement(), () => {
    focusInPlace(fallback);
  });
}

// Has focus that goes from the page with the element with the id, or with something in it, move on as
// the latest `move` moves it.
export function useMovesOn(id: string, move: () => void): void {
  const latest = useLatest(move);

  useLayoutEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

    if (element !== null) {
      movesOnWith(element, () => {
        latest.current();
      });
    }
  }, [id, latest]);
}

// The same, where nothing else moves it on, as in what's open over the panel: once the element's gone with
// focus in it, and leaves it nowhere.
export function useMovesOnItself(id: string, move: () => void): void {
  const latest = useLatest(move);

  useMovesOn(id, move);
  useLayoutEffect(
    () => () => {
      if (focusedElement()?.closest?.(`#${CSS.escape(id)}`)) {
        setTimeout(() => {
          if (focusedElement() === null) {
            latest.current();
          }
        }, 0);
      }
    },
    [id, latest],
  );
}

// Has focus that goes from the page with the bar with the id move on, while the view it was in is still
// there, to what's in the place of the view's file at the index, as it does once an action is done.
// Without a view, it moves on nowhere itself.
export function useMovesOnInView(id: string, view: string | undefined, file: number): void {
  const focus = useContext(KeyboardFocusContext);

  useMovesOn(id, () => {
    if (view !== undefined && isOnPage(view)) {
      focus.toPlace([file, fileBar]);
    }
  });
}

// Whether focus, and the page's text selection, are still as they are now, as the returned function is
// asked later.
function restingNow(): () => boolean {
  const focused = focusedElement();
  const mark = selectionMark();

  return () =>
    focusedElement() === focused &&
    (mark === undefined ? selectionMark() === undefined : markedStill(mark) !== undefined);
}

// Where focus goes back to once what took it from the panel closes.
export interface FocusReturn {
  // Has it go back to what has it now, or once that's gone, on from there.
  keep: () => void;
  // Has it go nowhere, as it moves on elsewhere.
  leave: () => void;
}

// Moves focus back where it was, as last kept, once what's `open` over the panel with the id closes, or
// once that's gone, and moves it on nowhere, to what's open in the sidebar, or if it was nowhere, to the
// panel.
export function useFocusReturn(open: boolean, panel: string): FocusReturn {
  const focus = useContext(KeyboardFocusContext);
  const returnFocus = useRef<() => void>(undefined);

  useEffect(() => {
    if (!open) {
      return () => {};
    }

    return () => {
      setTimeout(() => {
        returnFocus.current?.();
      }, 0);
    };
  }, [open]);

  return useMemo(
    () => ({
      keep: () => {
        returnFocus.current =
          focusedElement() === null
            ? focusReturner(panel)
            : returnerTo(focusedElement(), () => {
                focus.toSidebar("fallback");
              });
      },
      leave: () => {
        returnFocus.current = undefined;
      },
    }),
    [panel, focus],
  );
}

// What has focus that has moved from the comment, as it went, to the lines it was on, move on to the
// thread the sidebar lists in its place, if it was posted, once a diff shows it, unless focus, or
// what's selected, has moved on by then.
export function useTakenPlace(listed: readonly ListedThread[]): (comment: ReviewComment) => void {
  const focus = useContext(KeyboardFocusContext);

  const taken = useMemo(
    () =>
      takenPlace((thread) => {
        clearSelection();
        focus.stayOnComment(thread);
      }),
    [focus],
  );

  useEffect(() => {
    taken.list(listed);
  }, [taken, listed]);

  return useCallback(
    (comment) => {
      taken.await({ comment, isResting: restingNow() });
    },
    [taken],
  );
}
