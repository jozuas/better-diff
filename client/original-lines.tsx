import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import type { ThreadChange } from "../shared/pull-threads";
import { useStyles } from "./diff-styles";
import { paseoMonospace } from "./listed-styles";

interface OriginalLinesProps {
  lines: ThreadChange["was"] | undefined;
  theme: PluginTheme;
}

const none: ThreadChange["was"] = [];

// The lines a thread was on, those that have changed since as a diff has the lines it removes.
export function OriginalLines({ lines = none, theme }: OriginalLinesProps): ReactElement | null {
  const styles = useStyles(theme);

  return lines.length === 0 ? null : (
    <View role="group" accessibilityLabel="Original lines" dataSet={paseoMonospace}>
      {lines.map(({ text, isKept }, index) => {
        const fromLast = lines.length - index;

        return (
          <View key={fromLast} style={[styles.line, isKept ? styles.context : styles.removed]}>
            <Text selectable style={styles.text}>
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
