import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useId, useState } from "react";
import { View } from "react-native";

import { handled, heard } from "./key-events";
import type { Hint } from "./key-hints";
import { useKeys } from "./keyboard";
import type { CommandIn } from "./keymap";
import type { PlaceMark } from "./marked";
import type { PullFocus } from "./pull-focus";
import { PullItem } from "./pull-item";
import { usePullStyles } from "./pull-styles";
import { rowTint } from "./thread-listing";
import type { PullPlace } from "./thread-sections";
import { onMac } from "./web";

type Tint = ReturnType<typeof rowTint>;

interface RowButtonsProps {
  // Whether they show, and what the row they're over is tinted as.
  shown: boolean;
  tint: Tint;
  children: ReactNode;
  theme: PluginTheme;
}

// A row's buttons, over the end of its first line while the pointer is over it.
function RowButtons({ shown, tint, children, theme }: RowButtonsProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <View
      pointerEvents={shown ? "auto" : "none"}
      style={[styles.buttons, styles[tint], !shown && styles.unseen]}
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
  // Whether it's marked as the one last moved to, and whether it's unfolded, where it unfolds.
  current: boolean;
  unfolded: boolean | undefined;
  onPress: () => void;
  // What it's marked with, if anything, and the ID of what else is said of it, if there's anything.
  marks?: PlaceMark;
  describedBy?: string | undefined;
  // Its buttons, over its end while the pointer is over it, what it shows, and what's under that.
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
  const tint = rowTint(current, hovered);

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
        style={[styles.row, styles[tint]]}
        onPress={onPress}
      >
        {() => <View style={styles.face}>{children}</View>}
      </PullItem>
      <RowButtons shown={hovered} tint={tint} theme={theme}>
        {buttons}
      </RowButtons>
      {under}
    </View>
  );
}
