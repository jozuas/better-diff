import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useId, useLayoutEffect, useState } from "react";
import { View } from "react-native";

import { useMovesOn } from "./focus-return";
import { handled, heard } from "./key-events";
import type { Hint } from "./key-hints";
import { useKeys } from "./keyboard";
import type { CommandIn } from "./keymap";
import type { PlaceMark } from "./marked";
import type { PullFocus } from "./pull-focus";
import { PullItem } from "./pull-item";
import { rowEnd, usePullStyles } from "./pull-styles";
import { RowEndContext } from "./row-end";
import { rowTint } from "./thread-listing";
import type { PullPlace } from "./thread-sections";
import { holdsFocus, onMac, scrollIntoView } from "./web";

interface RowButtonsProps {
  shown: boolean;
  // Hears how much of the row's width they take, but for what's after its text.
  onWidth: (width: number) => void;
  children: ReactNode;
  theme: PluginTheme;
}

// A row's buttons, at the end of its first line while the pointer is over it.
function RowButtons({ shown, onWidth, children, theme }: RowButtonsProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <View
      pointerEvents={shown ? "auto" : "none"}
      style={[styles.buttons, !shown && styles.unseen]}
      onLayout={({ nativeEvent: { layout } }) => {
        onWidth(layout.width - rowEnd);
      }}
    >
      {children}
    </View>
  );
}

interface PullRowProps<In extends "pullItem" | "threadItem"> {
  // What it's called, and all it says, as that's read aloud.
  label: string;
  says: string;
  // Where focus on it is, and where its keys are, with what does what one gives, with focus on the row
  // itself, or what's in it, and says whether it did anything, and what the strip of keys says of them.
  place: PullPlace;
  keys: In;
  onCommand: (command: CommandIn<In>, own: boolean) => boolean;
  hints: () => Hint[];
  focus: PullFocus;
  // Whether it's marked as the one last moved to, which scrolls into view as that's elsewhere, and whether
  // it's unfolded, where it unfolds.
  current: boolean;
  unfolded: boolean | undefined;
  onPress: () => void;
  // What it's marked with, if anything, and the ID of what else is said of it, if there's anything.
  marks?: PlaceMark;
  describedBy?: string | undefined;
  // Its buttons, at its end while the pointer is over it, what it shows, whose first line leaves them room,
  // and what's under that.
  buttons: ReactNode;
  children: ReactNode;
  under?: ReactNode;
  theme: PluginTheme;
}

// A row the pull request's tab lists.
export function PullRow<In extends "pullItem" | "threadItem">({
  label,
  says,
  place,
  keys,
  onCommand,
  hints,
  focus,
  current,
  unfolded,
  onPress,
  marks,
  describedBy,
  buttons,
  children,
  under,
  theme,
}: PullRowProps<In>): ReactElement {
  const styles = usePullStyles(theme);
  const row = useId();
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [width, setWidth] = useState(0);

  // Not as it's pressed, as the press would then land on what's come under the pointer.
  useLayoutEffect(() => {
    if (current && !holdsFocus(row)) {
      scrollIntoView(id);
    }
  }, [current, row, id]);

  useMovesOn(row, () => {
    focus.toNearest(place);
  });
  useKeys(row, (event) =>
    handled(heard(keys, event, onMac()), (command) => onCommand(command, event.target?.id === id)),
  );

  return (
    <View
      nativeID={row}
      dataSet={marks}
      style={hovered && styles.over}
      role="listitem"
      accessibilityLabel={label}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <PullItem
        id={id}
        place={place}
        focus={focus}
        label={says}
        hints={hints}
        accessibilityState={{ selected: current }}
        aria-expanded={unfolded}
        aria-describedby={describedBy}
        style={[styles.row, styles[rowTint(current, hovered)]]}
        onPress={onPress}
      >
        {() => (
          <RowEndContext value={hovered ? width : 0}>
            <View style={styles.face}>{children}</View>
          </RowEndContext>
        )}
      </PullItem>
      <RowButtons shown={hovered} onWidth={setWidth} theme={theme}>
        {buttons}
      </RowButtons>
      {under}
    </View>
  );
}
