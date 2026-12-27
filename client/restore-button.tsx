import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useLayoutEffect } from "react";
import { StyleSheet, View } from "react-native";

import type { SentReview } from "./comments";
import { restMark } from "./key-events";
import { chordOf } from "./keymap";
import type { ReviewKeys } from "./review-keys";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { onMac, useLatest } from "./web";

interface RestoreButtonProps {
  // What keys anywhere in the panel restore it with.
  keys: Pick<ReviewKeys, "addRestorer">;
  sent: Pick<SentReview, "what" | "to">;
  onRestore: () => void;
  theme: PluginTheme;
}

// Cut short with what's in it, where there's no room for all of what the agent's called.
const styles = StyleSheet.create({ box: { flexShrink: 1, minWidth: 0 } });

// Restores the review last sent, or the comment, as its key does from anywhere in the panel.
export function RestoreButton({ keys, sent, onRestore, theme }: RestoreButtonProps): ReactElement {
  const latest = useLatest(onRestore);
  const label = `Restore ${sent.what} sent to ${sent.to}`;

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
