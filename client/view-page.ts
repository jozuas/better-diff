// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useContext, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import type { Controls } from "./actions";
import { takesText } from "./key-events";
import type { Unchanged } from "./lines";
import { shownFileOf } from "./place";
import type { ViewPage } from "./place";
import { focusedId, unfocusedId } from "./selection";
import { afterRender, KeptPlaceContext, offsetIn, scrollBy, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageMoveEvent {
  readonly target: { readonly closest?: (selectors: string) => object | null } | null;
}

interface PageElement {
  readonly id: string;
  readonly tagName: string;
  readonly isContentEditable: boolean;
  closest: (selectors: string) => PageElement | null;
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  getBoundingClientRect: () => { readonly top: number; readonly bottom: number };
  querySelectorAll: (selectors: string) => Iterable<PageElement>;
  readonly parentElement: PageElement | null;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  readonly activeElement: PageElement | null;
  addEventListener: (type: string, listener: (event: PageMoveEvent) => void, capture: true) => void;
  removeEventListener: (
    type: string,
    listener: (event: PageMoveEvent) => void,
    capture: true,
  ) => void;
};

declare function requestAnimationFrame(task: () => void): void;

declare function getComputedStyle(element: PageElement): {
  readonly position: string;
  readonly top: string;
};

declare const CSS: { escape: (identifier: string) => string };

// Whether the element, or what it's in in the view, is stuck below the view's top, as the view's sticky
// headers are, and what useStuckAt has stay there.
function isStuck(element: PageElement, view: PageElement): boolean {
  if (element === view) {
    return false;
  }

  const { position, top } = getComputedStyle(element);
  const parent = element.parentElement;

  if (position !== "sticky") {
    return parent !== null && isStuck(parent, view);
  }

  const offset = element.getBoundingClientRect().top - view.getBoundingClientRect().top;

  return offset <= Number(top.replace("px", ""));
}

// What has focus in the view, given its element.
function focusIn(view: PageElement, focused: PageElement): ReturnType<ViewPage["inFocus"]> {
  const { top, bottom } = focused.getBoundingClientRect();
  const shown = view.getBoundingClientRect();
  const placed = isStuck(focused, view) ? "stuck" : "placed";

  return {
    what: takesText(focused) ? "text" : focused,
    element: focused,
    offset: top - shown.top,
    end: bottom - shown.top,
    shows: bottom > shown.top && top < shown.bottom ? placed : "hidden",
  };
}

// The element with the id `view`, which scrolls, as what it shows keeps its place: each line on
// either side of a side-by-side view as the side with focus has it.
export function viewPage(view: string): ViewPage {
  function scroller(): PageElement | null {
    return Platform.OS === "web" ? document.querySelector(`#${CSS.escape(view)}`) : null;
  }

  return {
    ids: () => [...(scroller()?.querySelectorAll("[id]") ?? [])].map(({ id }) => focusedId(id)),
    offsetOf: (id) =>
      id === undefined ? undefined : (offsetIn(view, id) ?? offsetIn(view, unfocusedId(id))),
    scrollTop: () => scroller()?.scrollTop ?? 0,
    atEnd: () => {
      const element = scroller();

      return (
        element !== null && element.scrollTop >= element.scrollHeight - element.clientHeight - 1
      );
    },
    scrollBy: (distance) => {
      scrollBy(view, distance);
    },
    inFocus: () => {
      const element = scroller();
      const focused = document.activeElement;

      return element === null || focused?.closest(`#${CSS.escape(view)}`) !== element
        ? undefined
        : focusIn(element, focused);
    },
  };
}

// Runs the task before the page shows what's rendered next.
export function nextFrame(task: () => void): void {
  requestAnimationFrame(task);
}

// Calls the latest listener each time the element with the id scrolls, or what's in it does, or once focus
// has moved in it, into it or out of it, whenever it's on the page.
export function useMoved(id: string, listener: () => void): void {
  const latest = useLatest(listener);

  useEffect(() => {
    if (Platform.OS !== "web") {
      return () => {};
    }

    function isIn({ target }: PageMoveEvent): boolean {
      return (target?.closest?.(`#${CSS.escape(id)}`) ?? null) !== null;
    }

    function hearScroll(event: PageMoveEvent): void {
      if (isIn(event)) {
        latest.current();
      }
    }

    // A browser may tell of focus that leaves what's taken off the page before it is.
    function hearFocus(event: PageMoveEvent): void {
      if (isIn(event)) {
        afterRender(() => {
          latest.current();
        });
      }
    }

    document.addEventListener("scroll", hearScroll, true);
    document.addEventListener("focusin", hearFocus, true);
    document.addEventListener("focusout", hearFocus, true);

    return () => {
      document.removeEventListener("scroll", hearScroll, true);
      document.removeEventListener("focusin", hearFocus, true);
      document.removeEventListener("focusout", hearFocus, true);
    };
  }, [id, latest]);
}

// Has the view keep the places of the lines it shows of the file at the path, at the container, and
// settle, keeping its place, each time it renders, with whether an action is running.
export function useKeptLines(
  path: string,
  hunks: Parameters<typeof shownFileOf>[1],
  unchanged: Unchanged,
  container: string,
  controls: Controls,
): void {
  const kept = useContext(KeptPlaceContext);
  const busy = useSyncExternalStore(controls.subscribe, () => controls.state().busy);

  const lines = useMemo(
    () => shownFileOf(path, hunks, unchanged, container),
    [path, hunks, unchanged, container],
  );

  useLayoutEffect(() => kept.show(container, lines), [kept, container, lines]);

  useLayoutEffect(() => {
    kept.settle(busy);
  });
}
