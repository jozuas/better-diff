import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { UnchangedButton } from "./hunk-buttons";
import { unchangedButton, unchangedLabel } from "./labels";
import type { AtBar } from "./lines";
import type { FoldOver } from "./runs";

function useStyles(theme: PluginTheme) {
  return useMemo(
    () =>
      StyleSheet.create({
        // As a hunk's bar, with only its middle.
        bar: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 12,
          paddingVertical: 6,
          backgroundColor: theme.colors.surface0,
        },
        line: {
          position: "absolute",
          left: 0,
          right: 0,
          top: "50%",
          height: 1,
          backgroundColor: theme.colors.border,
        },
      }),
    [theme],
  );
}

interface UnchangedBarProps {
  // Where in the file it is.
  place: string;
  // What its middle says of the unchanged lines there, and whether it hides them, rather than shows
  // them.
  label: string;
  hides: boolean;
  onPress: () => void;
  theme: PluginTheme;
}

// A bar where unchanged lines are left out other than over a hunk, as a hunk's without one: a line across
// the diff, with how many they are in its middle, which shows them, or once they show, while the pointer
// is over the bar, what hides them again.
function UnchangedBar({ place, label, hides, onPress, theme }: UnchangedBarProps): ReactElement {
  const styles = useStyles(theme);
  const [pointed, setPointed] = useState(false);

  return (
    <View
      role="group"
      accessibilityLabel={place}
      style={styles.bar}
      onPointerEnter={() => {
        setPointed(true);
      }}
      onPointerLeave={() => {
        setPointed(false);
      }}
    >
      <View role="separator" style={styles.line} />
      <UnchangedButton
        label={label}
        hides={hides}
        hidden={hides && !pointed}
        keyed={false}
        onPress={onPress}
        theme={theme}
      />
    </View>
  );
}

interface EndBarProps {
  path: string;
  // The unchanged lines it's for.
  below: AtBar;
  onPress: () => void;
  theme: PluginTheme;
}

// The bar at the end of a file's diff, for the unchanged lines after the last hunk, if there are any.
export function EndBar({ path, below, onPress, theme }: EndBarProps): ReactElement | null {
  const button = unchangedButton(below.unchanged, below.shown);

  return button === undefined ? null : (
    <UnchangedBar place={`End of ${path}`} {...button} onPress={onPress} theme={theme} />
  );
}

interface FoldBarProps {
  path: string;
  fold: FoldOver;
  onUnfold: (fold: FoldOver) => void;
  theme: PluginTheme;
}

// The bar over an unchanged line that shows for what's on it, or near it, for the lines left out over
// that.
export function FoldBar({ path, fold, onUnfold, theme }: FoldBarProps): ReactElement {
  return (
    <UnchangedBar
      place={`Before line ${String(fold.line.newNumber)} of ${path}`}
      label={unchangedLabel(fold.count, false)}
      hides={false}
      onPress={() => {
        onUnfold(fold);
      }}
      theme={theme}
    />
  );
}
