import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { chordOf } from "./keymap";
import { ShortcutTip } from "./shortcut-tip";
import { shortcutText } from "./shortcuts";
import { onMac } from "./web";

interface ShowMoreProps {
  label: string;
  onMore: () => void;
  theme: PluginTheme;
}

// Shows more of a pull request's overview, or less, as E in it does, which shows under it once the
// pointer rests on it.
export function ShowMore({ label, onMore, theme }: ShowMoreProps): ReactElement {
  const fonts = useContext(FontSizesContext);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        button: { alignSelf: "flex-start", borderRadius: 4 },
        text: {
          fontSize: fonts.small,
          lineHeight: Math.round(1.5 * fonts.small),
          color: theme.colors.foregroundMuted,
        },
        hovered: { color: theme.colors.foreground },
        // From the button's left edge, as it's at the start of its row.
        tip: { right: "auto", left: 0 },
      }),
    [theme, fonts],
  );

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
      onPress={onMore}
    >
      {({ hovered, pressed }) => (
        <>
          <Text selectable={false} style={[styles.text, hovered && styles.hovered]}>
            {label}
          </Text>
          <ShortcutTip
            shortcut={shortcutText(chordOf("overview", "more", onMac()), onMac())}
            resting={hovered && !pressed}
            style={styles.tip}
            theme={theme}
          />
        </>
      )}
    </Hoverable>
  );
}
