// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useContext, useEffect } from "react";
import { Platform } from "react-native";

import { KeyboardFocusContext } from "./focus";
import type { BarAt } from "./focus";
import { scrollsView, takesText } from "./key-events";
import type { KeyEvent } from "./key-events";
import { atEnd, kindsOf } from "./line-cursor";
import { fileId, hunkId, lineId, unfocusedId } from "./selection";
import { selectedNow } from "./text-selection";
import { onMac, pointUnder, rectOf } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  readonly tagName: string;
  readonly isContentEditable: boolean;
  readonly dataset: Readonly<Record<string, string | undefined>>;
  readonly isConnected: boolean;
  closest: (selectors: string) => PageElement | null;
  contains: (element: PageElement | null) => boolean;
  focus: (options: { preventScroll: boolean }) => void;
  getBoundingClientRect: () => {
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly width: number;
  };
}

interface PageEvent {
  readonly target: PageElement | null;
  readonly timeStamp: number;
}

interface PageEvents {
  keydown: KeyEvent & PageEvent;
  pointerdown: PageEvent;
  wheel: PageEvent;
  scroll: PageEvent;
}

declare const document: {
  querySelector: (selectors: string) => PageElement | null;
  elementFromPoint: (x: number, y: number) => PageElement | null;
  readonly activeElement: PageElement | null;
  addEventListener: <Type extends keyof PageEvents>(
    type: Type,
    listener: (event: PageEvents[Type]) => void,
    options: { capture: true; passive: true },
  ) => void;
  removeEventListener: <Type extends keyof PageEvents>(
    type: Type,
    listener: (event: PageEvents[Type]) => void,
    capture: true,
  ) => void;
};

declare const CSS: { escape: (identifier: string) => string };

// A bar's height, or so: how much of the end of what's taller has to show for it to be in sight.
const barHeight = 40;

// Whether the element is in sight: the end of what's of it in the view it scrolls in, or all of a bar but
// less than half, isn't covered, as bars stuck at the view's top cover what scrolls under them.
function isInSight(element: PageElement): boolean {
  const { top, bottom, left, width } = element.getBoundingClientRect();
  const view = element.closest("[data-rest]")?.getBoundingClientRect() ?? { top, bottom };
  const start = Math.max(top, view.top);
  const end = Math.min(bottom, view.bottom);

  return (
    start < end &&
    element.contains(
      document.elementFromPoint(left + width / 3, end - Math.min(end - start, barHeight) / 2),
    )
  );
}

// Moves focus to the element with the id where it's in sight, without scrolling to it, and says whether
// it is.
export function focusInSight(id: string): boolean {
  const element = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;

  if (element === null || !isInSight(element)) {
    return false;
  }

  element.focus({ preventScroll: true });

  return true;
}

interface HunkInView {
  hunk: Parameters<typeof kindsOf>[0];
  at: BarAt;
  // The hunk's bar and the view, by their ids, and how far below the view's top the bar stays, under
  // its file's, if it does.
  bar: string;
  view: string;
  stuckBelow: number | undefined;
}

// Whether the hunk's lines are taller than what the view shows of them under the bars at its top.
export function isTallerThanView({ hunk, at, bar, view, stuckBelow = 0 }: HunkInView): boolean {
  const [file, index] = at;
  const container = fileId(view, file);

  // Side by side, the lines of one side may go on further down than the other's.
  const ends = (["old", "new"] as const)
    .map((side) => atEnd(kindsOf(hunk), side, "last")?.head ?? 0)
    .map((line) => lineId(container, index, line))
    .flatMap((line) => [pointUnder(line).y, pointUnder(unfocusedId(line)).y]);

  const lines = Math.max(...ends) - rectOf(hunkId(container, index)).y;

  return lines > rectOf(view).height - stuckBelow - rectOf(bar).height;
}

// How long after a key a view goes on scrolling by it, at most, in milliseconds.
const scrolling = 1000;

// Has focus go along with the view with the id: once a key that scrolls it has taken what has focus in it
// out of sight, focus moves to a bar that's in sight, unless it's a box being written in, or lines are
// selected, so that keys act on what shows. The pointer scrolling it leaves focus where it is.
export function useFocusInSight(view: string): void {
  const focus = useContext(KeyboardFocusContext);

  useEffect(() => {
    if (Platform.OS !== "web") {
      return () => {};
    }

    // What had focus as the last key was pressed, if that scrolls the view, and when that was.
    let scrolled: { from: PageElement; at: number } | undefined;

    function press(event: PageEvents["keydown"]): void {
      const from = document.activeElement;
      const scroller = from?.closest(`#${CSS.escape(view)}`) ?? null;

      scrolled =
        from !== null && scroller !== null && from !== scroller && scrollsView(event, onMac())
          ? { from, at: event.timeStamp }
          : undefined;
    }

    function forget(): void {
      scrolled = undefined;
    }

    function follow({ timeStamp }: PageEvent): void {
      if (
        scrolled !== undefined &&
        timeStamp - scrolled.at < scrolling &&
        scrolled.from.isConnected &&
        !takesText(scrolled.from) &&
        !isInSight(scrolled.from) &&
        selectedNow(view) === undefined
      ) {
        focus.toSight();
      }
    }

    const capture = { capture: true, passive: true } as const;

    document.addEventListener("keydown", press, capture);
    document.addEventListener("pointerdown", forget, capture);
    document.addEventListener("wheel", forget, capture);
    document.addEventListener("scroll", follow, capture);

    return () => {
      document.removeEventListener("keydown", press, true);
      document.removeEventListener("pointerdown", forget, true);
      document.removeEventListener("wheel", forget, true);
      document.removeEventListener("scroll", follow, true);
    };
  }, [view, focus]);
}
