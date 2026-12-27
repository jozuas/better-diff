// What a drag over a hunk's lines starts from: a line's number, or its comment button.
type DragStart = "number" | "comment";

// What each is marked with on the page, which a press of it is told by.
export const dragMark = {
  number: { drags: "number" },
  comment: { drags: "comment" },
} as const satisfies Record<DragStart, { drags: DragStart }>;

const dragMarked = "[data-drags]";

// What the pointer is pressed on, as far as a drag needs it.
interface Marked {
  readonly dataset?: Readonly<Record<string, string | undefined>>;
}

interface Pressed {
  closest?: (selectors: string) => Marked | null;
}

// What a drag from the element would start from, if it's in one.
export function draggedFrom(pressed: Pressed | null): DragStart | undefined {
  const mark = pressed?.closest?.(dragMarked)?.dataset?.["drags"];

  return mark === "number" || mark === "comment" ? mark : undefined;
}

interface Press {
  readonly target: Pressed | null;
  // Which of the pointer's buttons is pressed: 0 for the main one.
  readonly button: number;
  readonly ctrlKey: boolean;
  // Such as "mouse", or "touch".
  readonly pointerType: string;
}

// What the press starts a drag from, if it does: not a finger's, which scrolls the view, nor one
// with Ctrl, which opens the lines' menu on a Mac.
export function dragStart({ target, button, ctrlKey, pointerType }: Press): DragStart | undefined {
  return button === 0 && !ctrlKey && pointerType !== "touch" ? draggedFrom(target) : undefined;
}

// The hunk's lines on the page, on the side they're dragged over, side by side.
export interface DraggedPage {
  // How far down the page the top of the line at the index is.
  topOf: (line: number) => number;
  // Selects the lines from the one at the index `anchor` to the one at `head`.
  select: (anchor: number, head: number) => void;
  // Scrolls the view to show the line, if it has to.
  reveal: (line: number) => void;
  // Starts a comment on the lines selected.
  comment: () => void;
}

// What a drag does as the pointer moves, by how far down the page it is, and once it's let go.
export interface Drag {
  move: (y: number) => void;
  letGo: () => void;
}

// Of the lines, one under the other, the one that far down the page: the last whose top isn't below
// it, so that what shows under a line is the line's, and what's under the last line the last's, or
// the first, above them all. Looks at as few of their tops as it can, as each is read off the page.
function lineLevelWith(
  first: number,
  others: readonly number[],
  y: number,
  topOf: DraggedPage["topOf"],
): number {
  const half = Math.floor(others.length / 2);
  const middle = others[half];

  if (middle === undefined) {
    return first;
  }

  return topOf(middle) <= y
    ? lineLevelWith(middle, others.slice(half + 1), y, topOf)
    : lineLevelWith(first, others.slice(0, half), y, topOf);
}

// What selects the lines from the one the pointer was pressed on, that far down the page, to the
// one it's dragged to, however far past the hunk's ends or its side it goes, showing that line. A
// press on a number selects its line, and one on a comment button nothing until it's dragged to
// another line: let go from there, it starts a comment on those selected, and without that it's the
// button's own. None with no lines to drag over.
export function dragOver(
  lines: readonly number[],
  from: { start: DragStart; y: number },
  page: DraggedPage,
): Drag | undefined {
  const [first, ...others] = lines;

  if (first === undefined) {
    return undefined;
  }

  const anchor = lineLevelWith(first, others, from.y, page.topOf);
  let head = anchor;
  let isDragged = false;

  if (from.start === "number") {
    page.select(anchor, anchor);
  }

  return {
    move: (y) => {
      const next = lineLevelWith(first, others, y, page.topOf);

      if (next !== head) {
        head = next;
        isDragged = true;
        page.select(anchor, head);
        page.reveal(head);
      }
    },
    letGo: () => {
      if (isDragged && from.start === "comment") {
        page.comment();
      }
    },
  };
}

interface PointerAt {
  readonly clientY: number;
}

// What hears the pointer wherever on the page it is, until the signal's aborted.
export interface PointerPage {
  addEventListener: (
    type: "pointermove" | "pointerup" | "pointercancel",
    listener: (event: PointerAt) => void,
    options: { capture: boolean; signal: AbortSignal },
  ) => void;
}

// Has the drag there is by then, if any, hear where the pointer moves on the page, until it's let
// go or the browser takes it over, as to scroll.
export function followPointer(page: PointerPage, drag: () => Drag | undefined): void {
  const following = new AbortController();
  const options = { capture: true, signal: following.signal };

  function move({ clientY }: PointerAt): void {
    drag()?.move(clientY);
  }

  page.addEventListener("pointermove", move, options);

  page.addEventListener(
    "pointerup",
    (at) => {
      following.abort();
      move(at);
      drag()?.letGo();
    },
    options,
  );

  page.addEventListener(
    "pointercancel",
    () => {
      following.abort();
    },
    options,
  );
}
