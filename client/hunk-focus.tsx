import type { ReactElement } from "react";
import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import type { ViewProps } from "react-native";
import { View } from "react-native";

import type { BarRequests } from "./bar-requests";
import { KeyboardFocusContext } from "./focus";
import type { HunkEnd } from "./focus";
import { useMovesOn } from "./focus-return";
import type { OpenFile } from "./groups";
import { focusInSight } from "./in-sight";
import type { Cursor } from "./line-cursor";
import { rectOf, useLatest } from "./web";

// A hunk whose bar keys move focus to, and whose lines they select.
export interface FocusedHunk {
  index: number;
  // What it's known by as long as it's there, whichever lines it has by now.
  shownBy: string;
  file: OpenFile;
  // Its file's index in the view.
  fileIndex: number;
  // What asks the hunk's lines to show the bar over them, as once the keyboard selects them, or to
  // start a comment on them, and what asks for focus back in them.
  requests: BarRequests;
  // Called with the hunk's index, and its bar's height now, as the view may show it before its layout
  // is heard, to scroll the view to show the hunk from its start.
  onShow: (hunk: number, barHeight: number) => void;
  // Moves focus on from its bar, which had it, once the hunk that was known by that is gone.
  onGone: (hunk: string) => void;
}

interface HunkFocusProps extends FocusedHunk, ViewProps {
  // What selects the hunk's lines.
  lines: { enter: (end: HunkEnd) => void; select: (lines: Cursor) => void };
  nativeID: string;
}

// The hunk's bar itself, which the panel's keyboard focus moves to, showing the hunk or selecting its
// lines, and which takes focus back into them once a comment on them asks. Once the hunk is gone with
// focus on it, focus moves on from there.
export function HunkFocus({
  file: { group, path },
  fileIndex,
  index,
  shownBy,
  requests,
  onShow,
  onGone,
  lines,
  nativeID,
  ...bar
}: HunkFocusProps): ReactElement {
  const element = useRef<View>(null);
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(lines);

  useMovesOn(nativeID, () => {
    onGone(shownBy);
  });

  useLayoutEffect(
    () =>
      focus.addStop({
        file: { group, path },
        at: [fileIndex, index],
        focus: () => {
          element.current?.focus();
        },
        show: () => {
          onShow(index, rectOf(nativeID).height);
        },
        focusInSight: () => focusInSight(nativeID),
        enter: (end) => {
          latest.current.enter(end);
        },
      }),
    [focus, group, path, fileIndex, index, nativeID, onShow, latest],
  );

  useEffect(
    () =>
      requests.onEnter(index, (entered) => {
        focus.toBarAt([fileIndex, index]);

        if (entered !== undefined) {
          latest.current.select(entered);
        }
      }),
    [focus, requests, fileIndex, index, latest],
  );

  return (
    <View
      ref={element}
      nativeID={nativeID}
      tabIndex={-1}
      role="group"
      accessibilityLabel={`Hunk ${index + 1} of ${path}`}
      {...bar}
    />
  );
}
