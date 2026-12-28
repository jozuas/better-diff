// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Platform } from "react-native";

import { fileId, hunkId, onSide, selectedIn, selectedLines, selectedRange } from "./selection";
import type { LineRange, SelectedLines } from "./selection";
import type { Focus } from "./side-by-side";
import { useLeftOutOfSelection } from "./style-rules";
import { clearSelection, commentsMarked, onSelection } from "./text-selection";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  readonly dataset: Readonly<Record<string, string | undefined>>;
}

declare const document: { querySelector: (selectors: string) => PageElement | null };

declare const CSS: { escape: (identifier: string) => string };

// The lines, with what their hunk is known by, as it's marked on the page.
function inKnownHunk(view: string, range: LineRange): SelectedLines | undefined {
  const id = hunkId(fileId(view, range.file), range.hunk);
  const marked = Platform.OS === "web" ? document.querySelector(`#${CSS.escape(id)}`) : null;
  const hunk = marked?.dataset["known"];

  return hunk === undefined ? undefined : { range, hunk };
}

// The lines of the diffs in the element with the id `view` that the page's text selection touches. It
// hasn't the comments between the lines it touches, which are neither highlighted nor copied with them.
export function useSelectedLines(view: string): SelectedLines | undefined {
  const [selected, setSelected] = useState<SelectedLines>();

  useEffect(
    () =>
      onSelection(view, ({ touched, anchor }) => {
        const range = selectedRange(view, touched, anchor);
        const now = range && inKnownHunk(view, range);

        setSelected((before) => selectedLines(before, now));
      }),
    [view],
  );

  useLeftOutOfSelection(view, commentsMarked, selected !== undefined);

  return selected;
}

// The lines selected of the view's file at the index, where the hunk they're in is by now, of its hunks as
// they're known, and on the side with focus, side by side. The page's selection is cleared once that hunk
// has other lines, as an action on those selected would act on others then.
export function useStillSelected(
  selected: SelectedLines | undefined,
  file: number,
  hunks: readonly { name: string }[],
  focus: Focus | undefined,
): LineRange | undefined {
  const range = useMemo(() => {
    const names = hunks.map(({ name }) => name);

    return onSide(selectedIn(selected, file, names), focus);
  }, [selected, file, hunks, focus]);

  const isGone = selected !== undefined && range === undefined;

  useLayoutEffect(() => {
    if (isGone) {
      clearSelection();
    }
  }, [isGone]);

  return range;
}
