// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { Controls } from "./actions";
import { useHearsPresses } from "./answering";
import type { KeyboardFocus } from "./focus";
import { entersOnList } from "./focus-requests";
import type { FocusRequests } from "./focus-requests";
import { focusedElement } from "./focus-return";
import { atRest, handled, heard, restMark } from "./key-events";
import type { KeyEvent } from "./key-events";
import type { CommandIn, Place } from "./keymap";
import type { Point } from "./menu";
import type { Contained } from "./moving-on";
import { openCommand, panelCommand } from "./panel-keys";
import type { CompareTargets, FindTargets, SidebarTargets } from "./panel-keys";
import { markedHunk, pressedBar } from "./reveal";
import type { ReviewTargets } from "./review-keys";
import { focusRound, useNoTabStops } from "./tab-stops";
import { tabbedBy } from "./tabbing";
import { commentsMarked, selectedNow } from "./text-selection";
import { keepsFocus, onMac, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageMouseEvent {
  readonly target: PageTarget | null;
  readonly clientX: number;
  readonly clientY: number;
  preventDefault: () => void;
  stopPropagation: () => void;
}

export interface PageKeyboardEvent extends KeyEvent {
  readonly isComposing: boolean;
  readonly keyCode: number;
  // When it was pressed, in milliseconds since the page started.
  readonly timeStamp: number;
  preventDefault: () => void;
  stopPropagation: () => void;
}

interface PagePointerEvent {
  readonly target: PageTarget | null;
  // Which of the pointer's buttons is pressed: 0 for the main one.
  readonly button: number;
  readonly ctrlKey: boolean;
  // Such as "mouse", or "touch".
  readonly pointerType: string;
  readonly clientY: number;
}

// Where the pointer was let go.
interface PageReleaseEvent {
  readonly clientX: number;
  readonly clientY: number;
}

// What a pointer can be pressed on.
export interface PageTarget extends Contained {
  closest?: (selectors: string) => PageTarget | null;
  readonly dataset?: Readonly<Record<string, string | undefined>>;
  // Whether it's still on the page.
  readonly isConnected?: boolean;
  focus?: (options: { preventScroll: boolean }) => void;
}

// Focus coming to an element, or leaving it, from or for another, or none.
interface PageFocusEvent {
  readonly target: PageTarget | null;
  readonly relatedTarget: PageTarget | null;
}

// What an element's listeners hear, by the event they listen for.
interface PageEvents {
  focusin: PageFocusEvent;
  focusout: PageFocusEvent;
  dblclick: PageMouseEvent;
  mousedown: PageMouseEvent;
  contextmenu: PageMouseEvent;
  keydown: PageKeyboardEvent;
  keyup: PageKeyboardEvent;
  pointerdown: PagePointerEvent;
  pointerenter: PagePointerEvent;
  pointerleave: PagePointerEvent;
}

interface PageElement {
  contains: (target: PageTarget | null) => boolean;
  addEventListener: <Type extends keyof PageEvents>(
    type: Type,
    listener: (event: PageEvents[Type]) => void,
    capture: boolean,
  ) => void;
  removeEventListener: <Type extends keyof PageEvents>(
    type: Type,
    listener: (event: PageEvents[Type]) => void,
    capture: boolean,
  ) => void;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  addEventListener: (
    type: "pointerup" | "pointercancel",
    listener: (event: PageReleaseEvent) => void,
    capture: true,
  ) => void;
  removeEventListener: (
    type: "pointerup" | "pointercancel",
    listener: (event: PageReleaseEvent) => void,
    capture: true,
  ) => void;
};

declare const CSS: { escape: (identifier: string) => string };

// Calls the latest listener on each event of the type in the element with the id, while the caller
// is mounted, with whether the event happened on the element itself, rather than inside it: a
// listener that's new with each render isn't removed and added again. With `capture`, it hears the
// event before what's inside the element does.
export function useListener<Type extends keyof PageEvents>(
  id: string,
  type: Type,
  listener: (event: PageEvents[Type], own: boolean) => void,
  capture = false,
): void {
  const latest = useLatest(listener);

  useEffect(() => {
    const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

    function listen(event: PageEvents[Type]): void {
      latest.current(event, event.target === element);
    }

    element?.addEventListener(type, listen, capture);

    return () => {
      element?.removeEventListener(type, listen, capture);
    };
  }, [id, type, latest, capture]);
}

// Calls the latest listener on each double click on the element with the id.
export function useDoubleClick(id: string, listener: () => void): void {
  useListener(id, "dblclick", listener);
}

// Calls the latest listener with where the pointer is on each right click on the element with the
// id, in place of the page's own menu.
export function useContextMenu(id: string, listener: (point: Point) => void): void {
  useListener(id, "contextmenu", (event) => {
    event.preventDefault();
    listener({ x: event.clientX, y: event.clientY });
  });
}

// Leaves a right click on the element with the id to the page's own menu, as one in a text field
// pastes, rather than to the menu of what it's in.
export function usePageMenu(id: string): void {
  useListener(id, "contextmenu", (event) => {
    event.stopPropagation();
  });
}

// Calls the latest listener with each key pressed in the element with the id, and whether focus was
// on the element itself, rather than on something inside it, such as one of its buttons, while the
// caller is mounted. A key the listener says it handled does nothing else on the page, and nothing
// outside the element hears it. With `capture`, the element hears keys before what's inside it
// does.
export function useKeys(
  id: string,
  listener: (event: PageKeyboardEvent, own: boolean) => boolean,
  capture = false,
): void {
  useListener(
    id,
    "keydown",
    (event, own) => {
      if (listener(event, own)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    capture,
  );
}

// Calls the latest listener with the command each key pressed in the element with the id gives in
// the place, whether focus was on the element itself, and whether the key is held down, as
// useKeys does. A key held down whose command runs only once does nothing.
export function useCommands<In extends Place>(
  id: string,
  place: In,
  listener: (command: CommandIn<In>, own: boolean, repeat: boolean) => boolean,
  capture = false,
): void {
  useKeys(
    id,
    (event, own) =>
      handled(heard(place, event, onMac()), (command) => listener(command, own, event.repeat)),
    capture,
  );
}

// Has Tab, and Shift+Tab, go round what they reach in the dialog with the id, rather than out of it, or to
// the page-sized button behind it.
export function useTabRound(id: string): void {
  useKeys(id, (event) => {
    const by = tabbedBy(event);

    if (by !== undefined) {
      focusRound(id, by);
    }

    return by !== undefined;
  });
}

// Calls the latest listener with each key let go in the element with the id.
export function useKeyUp(id: string, listener: (event: PageKeyboardEvent) => void): void {
  useListener(id, "keyup", listener);
}

// What a view of the panel that scrolls takes: Tab doesn't reach it, as a browser has it reach a
// view that scrolls, and with focus on it, as after a click on empty space in it, the arrows move
// focus to what's open.
export const restingView = { tabIndex: -1, dataSet: restMark } as const;

// Keys anywhere in the panel with the id, which Tab reaches nothing in: `/` moves focus to the
// filter, F and C show the sidebar's tabs, B and H open the pickers of what's compared, R swaps the
// two, A opens the review, N and Shift+N move focus through the comments pending, T and Shift+T
// through the pull request's unresolved threads, Shift+G asks which agent to send those to, and
// Escape takes back the question an armed button asks, before anything else in the panel hears it.
// With focus nowhere in it that keys act on, the arrows move focus to what's open in the sidebar's
// tab that shows. Pressing the pointer in the panel, or focus moving on, as into a picker's field or
// out of the panel, gives up moving focus to what keys opened once it shows.
export function usePanelKeys(
  id: string,
  focus: KeyboardFocus,
  controls: Controls,
  find: FindTargets,
  compare: CompareTargets,
  sidebar: SidebarTargets,
  review: ReviewTargets,
): void {
  useNoTabStops(id);
  useHearsPresses();
  useCommands(id, "panel", (command) =>
    panelCommand(command, { focus, find, compare, sidebar, review }),
  );
  useCommands(id, "question", () => controls.cancel(), true);
  useKeys(
    id,
    (event, own) =>
      atRest(event.target, own) &&
      handled(heard("nowhere", event, onMac()), () => openCommand(focus)),
  );
  useListener(
    id,
    "pointerdown",
    () => {
      focus.abandon();
    },
    true,
  );
  useListener(id, "focusout", ({ relatedTarget }) => {
    if (relatedTarget !== null) {
      focus.abandon();
    }
  });
}

// What a hunk's lines are inside of, marked with the hunk, where the pointer can press them.
const hunkMarked = "[data-hunk]";

// What a line's comments are inside of is marked with, as commentsMarked has it, where a press is the
// comments', as in a comment being written.
export const commentsMark = { comments: "thread" };

// What takes focus itself once the pointer is pressed on it or in it, as a bar does: not a view
// that scrolls, which a press on its lines is in.
const takesFocus = "[tabindex]:not([data-rest])";

// Has a press of the pointer's main button in the element with the id, outside the bars and the
// lines' comments there, move focus once it's let go to the bar of the hunk whose lines it selected
// in the diffs of the element with the id `view`, or else of the hunk whose lines it was pressed
// on, so that keys act on what it pressed. A bar it's pressed on, or what's in one, takes focus
// itself, and a right click opens the lines' menu, which has focus then.
export function useFocusOnPress(id: string, view: string, focus: KeyboardFocus): void {
  useListener(
    id,
    "pointerdown",
    ({ target, button }) => {
      const focusable = target?.closest?.(takesFocus) ?? null;

      if (
        target === null ||
        button !== 0 ||
        (target.closest?.(commentsMarked) ?? null) !== null ||
        (focusable !== null &&
          document.querySelector(`#${CSS.escape(id)}`)?.contains(focusable) === true)
      ) {
        return;
      }

      const pressed = markedHunk(target.closest?.(hunkMarked)?.dataset?.["hunk"]);

      function release(): void {
        document.removeEventListener("pointerup", release, true);
        document.removeEventListener("pointercancel", release, true);

        const bar = pressedBar(selectedNow(view)?.range, pressed);

        if (bar !== undefined) {
          focus.toBarAt(bar);
        }
      }

      document.addEventListener("pointerup", release, true);
      document.addEventListener("pointercancel", release, true);
    },
    true,
  );
}

// Keeps the page's text selection, and focus, as they are when the pointer is pressed on the element
// with the id, rather than as a press elsewhere moves them: its buttons still hear the press. With the
// ID of a panel, only while focus is in it, as keys pressed next act there then.
export function useKeptSelection(id: string, panel?: string): void {
  useListener(id, "mousedown", (event) => {
    if (
      panel === undefined ||
      document.querySelector(`#${CSS.escape(panel)}:focus-within`) !== null
    ) {
      event.preventDefault();
    }
  });
}

// Calls `onPress` each time the pointer's main button is pressed in the element with the id,
// outside the lines' comments there, and `onRelease` with where it's let go after that, once the
// page's text selection has what the press made it, as a press in the selection clears it only
// once it's let go.
export function useSelecting(
  id: string,
  onPress: () => void,
  onRelease: (point: Point) => void,
): void {
  const released = useLatest(onRelease);

  useListener(id, "pointerdown", ({ target, button }) => {
    if (target === null || button !== 0 || (target.closest?.(commentsMarked) ?? null) !== null) {
      return;
    }

    onPress();

    function release({ clientX, clientY }: PageReleaseEvent): void {
      document.removeEventListener("pointerup", release, true);
      document.removeEventListener("pointercancel", release, true);
      setTimeout(() => {
        released.current({ x: clientX, y: clientY });
      }, 0);
    }

    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
  });
}

// Moves focus to what's open in the sidebar's tab that shows, or with nothing open, to the tab
// itself, and without tabs nowhere, once the changes are first listed in the panel with the id,
// unless focus is in a text field then, as in a message being written, already in the panel, or in
// what's been opened over it since, as the review is, as once Better Diff opens, and each time Paseo's
// command center asks for the workspace's panel, once it shows. Where the panel only then waits to
// know what to open, focus goes on to that once it has, if it's still where it went at first.
export function useFocusOnOpen(
  requests: FocusRequests,
  { workspace, panel }: { workspace: string; panel: string },
  focus: KeyboardFocus,
  { listed, landed }: { listed: boolean; landed: boolean },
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
    }
  }, [focus, landed]);
}
