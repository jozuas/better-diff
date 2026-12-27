import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useLayoutEffect } from "react";
import { StyleSheet, View } from "react-native";

import { restMark } from "./key-events";
import { chordOf } from "./keymap";
import type { ReviewKeys } from "./review-keys";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { onMac, useLatest } from "./web";

interface RestoreButtonProps {
  // What keys anywhere in the panel restore it with.
  keys: Pick<ReviewKeys, "addRestorer">;
  // What the agent it was sent to is called.
  to: string;
  onRestore: () => void;
  theme: PluginTheme;
}

// Cut short with what's in it, where there's no room for all of what the agent's called.
const styles = StyleSheet.create({ box: { flexShrink: 1, minWidth: 0 } });

// Restores the review last sent, as its key does from anywhere in the panel.
export function RestoreButton({ keys, to, onRestore, theme }: RestoreButtonProps): ReactElement {
  const latest = useLatest(onRestore);
  const label = `Restore review sent to ${to}`;

  useLayoutEffect(
    () =>
      keys.addRestorer(() => {
        latest.current();
      }),
    [keys, latest],
  );

  return (
    <View style={styles.box}>
      <TextButton
        label={label}
        accessibilityLabel={label}
        look="plain"
        disabled={false}
        onPress={onRestore}
        shortcut={shortcutText(chordOf("panel", "restore", onMac()), onMac())}
        dataSet={restMark}
        theme={theme}
      />
    </View>
  );
}
