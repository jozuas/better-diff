import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
import { chordOf } from "./keymap";
import { ShortcutTip } from "./shortcut-tip";
import { shortcutText } from "./shortcuts";
import { onMac } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        // Rounded as its box is, for its focus ring.
        button: { borderRadius: 6 },
        box: {
          height: fonts.button,
          justifyContent: "center",
          paddingHorizontal: fonts.buttonPadding,
          borderRadius: 6,
          overflow: "hidden",
        },
        // As wide as it's tall.
        brief: { width: fonts.button, alignItems: "center", paddingHorizontal: 0 },
        text: { fontSize: fonts.small, color: theme.colors.foreground },
      }),
    [theme, fonts],
  );
}

interface FaceProps {
  label: string;
  // Shows in place of its words where it's brief.
  icon: "ChevronDown" | "ChevronRight";
  isBrief: boolean;
  theme: PluginTheme;
}

function Face({ label, icon, isBrief, theme }: FaceProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const styles = useStyles(theme);

  return isBrief ? (
    <Icon name={icon} size={fonts.buttonIcon} color={theme.colors.foreground} />
  ) : (
    <Text selectable={false} style={styles.text}>
      {label}
    </Text>
  );
}

// What it says, and the icon that says so where it's brief.
const faces = {
  shown: { label: "Hide diff", icon: "ChevronDown" },
  hidden: { label: "Show diff", icon: "ChevronRight" },
} as const;

interface ShowDiffButtonProps {
  // Whether the diff shows.
  shown: boolean;
  // Whether it's an icon, rather than words.
  isBrief: boolean;
  onPress: () => void;
  theme: PluginTheme;
}

// Shows a file's diff where its view doesn't, or hides it again, as E in the file's bar does, which
// shows under it once the pointer rests on it.
export function ShowDiffButton({
  shown,
  isBrief,
  onPress,
  theme,
}: ShowDiffButtonProps): ReactElement {
  const styles = useStyles(theme);
  const { label, icon } = faces[shown ? "shown" : "hidden"];

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
      onPress={onPress}
    >
      {({ hovered, pressed }) => (
        <>
          <View style={[styles.box, isBrief && styles.brief]}>
            <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} filled />
            <Face label={label} icon={icon} isBrief={isBrief} theme={theme} />
          </View>
          <ShortcutTip
            shortcut={shortcutText(chordOf("bar", "more", onMac()), onMac())}
            resting={hovered && !pressed}
            theme={theme}
          />
        </>
      )}
    </Hoverable>
  );
}
