import type { ReactElement, ReactNode } from "react";
import { useId } from "react";
import { View } from "react-native";

import { useListener } from "./keyboard";
import { linesOn } from "./line-cursor";
import type { Kind } from "./line-cursor";
import { draggedFrom, dragOver, dragStart, followPointer } from "./line-drag";
import type { Drag, PointerPage } from "./line-drag";
import type { PointerHandlers } from "./pointed";
import { lineId } from "./selection";
import type { Focus } from "./side-by-side";
import { selectLines } from "./text-selection";
import { rectOf, useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const document: PointerPage;

interface LineDragging {
  // The id of the hunk's lines' element.
  id: string;
  // The id of the file's diff they're in, and the hunk's index in it.
  container: string;
  hunk: number;
  kinds: readonly Kind[];
  // Undefined for an inline view.
  focus: Focus | undefined;
  // Scrolls the view to show the line with the id.
  onReveal: (line: string) => void;
  // Starts a comment on the lines selected.
  onComment: () => void;
}

// Selects lines as the pointer drags over their numbers, or from the comment button of one, on the
// side it was pressed on, side by side, in place of the text a browser would select.
function useLineDragging(dragging: LineDragging): void {
  const latest = useLatest(dragging);

  function start(from: Parameters<typeof dragOver>[1]): Drag | undefined {
    const { container, hunk, kinds, focus, onReveal, onComment } = latest.current;

    return dragOver(linesOn(kinds, focus?.side), from, {
      topOf: (line) => rectOf(lineId(container, hunk, line)).y,
      select: (anchor, head) => {
        selectLines(container, hunk, anchor, head);
      },
      reveal: (line) => {
        onReveal(lineId(container, hunk, line));
      },
      comment: onComment,
    });
  }

  useListener(dragging.id, "pointerdown", (event) => {
    const pressed = dragStart(event);
    let drag: Drag | undefined;

    if (pressed !== undefined) {
      // Once the side it's on has focus, which pressing it gives it.
      setTimeout(() => {
        drag = start({ start: pressed, y: event.clientY });
      }, 0);
      followPointer(document, () => drag);
    }
  });

  useListener(dragging.id, "mousedown", (event) => {
    if (draggedFrom(event.target) !== undefined) {
      event.preventDefault();
    }
  });
}

interface DraggedLinesProps extends Omit<LineDragging, "id"> {
  // What hears the pointer come over the lines and leave them.
  pointer: PointerHandlers;
  children: ReactNode;
}

// A hunk's lines, which dragging over their numbers selects, and dragging from the comment button
// of one starts a comment on.
export function DraggedLines({ pointer, children, ...dragging }: DraggedLinesProps): ReactElement {
  const id = useId();

  useLineDragging({ ...dragging, id });

  return (
    <View nativeID={id} {...pointer}>
      {children}
    </View>
  );
}
