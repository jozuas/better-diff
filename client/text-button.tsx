import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, Ref } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { textButtonLook } from "./actions";
import type { TextLook } from "./actions";
import { bareRoom, FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
import type { restMark } from "./key-events";
import { ShortcutTip } from "./shortcut-tip";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => {
    const labels: Record<ReturnType<typeof textButtonLook>, string> = {
      plain: theme.colors.foreground,
      bare: theme.colors.foreground,
      quiet: theme.colors.foregroundMuted,
      primary: theme.colors.accentForeground,
      armed: theme.colors.surface0,
      warning: theme.colors.statusDanger,
    };

    return {
      ...StyleSheet.create({
        // Rounded as its box is, for its focus ring. No wider than what it's in, where its label is cut
        // short at its end.
        button: { maxWidth: "100%", borderRadius: 6 },
        box: {
          height: fonts.button,
          justifyContent: "center",
          paddingHorizontal: fonts.buttonPadding,
          borderRadius: 6,
          overflow: "hidden",
        },
        plain: {},
        // As tall as their labels need, and as near each other as words are.
        bare: { height: fonts.small + 10, paddingHorizontal: bareRoom },
        quiet: { height: fonts.small + 10, paddingHorizontal: bareRoom },
        warning: {},
        primary: { backgroundColor: theme.colors.accent },
        armed: { backgroundColor: theme.colors.statusDanger },
        disabled: { opacity: 0.5 },
        text: { fontSize: fonts.small },
        tip: { top: "auto", bottom: "100%", marginTop: 0, marginBottom: 4 },
      }),
      labels,
    };
  }, [theme, fonts]);
}

interface TextButtonProps {
  label: string;
  // What it's called, which says what it does where its label alone doesn't, as Cancel doesn't.
  accessibilityLabel: string;
  onPress: () => void;
  look: TextLook;
  // Whether it asks for confirmation before it does what it's for.
  confirms?: boolean;
  disabled: boolean;
  buttonRef?: Ref<View> | undefined;
  // How its key is written, if it has one, which shows above it once the pointer rests on it, as
  // the panel ends under it.
  shortcut?: string | undefined;
  // What it's marked with, as an icon button is.
  dataSet?: typeof restMark | undefined;
  theme: PluginTheme;
}

// A button with a label, tinted in its label's colour while the pointer is over it, and more while
// it's pressed, and in the danger colour then if it asks for confirmation.
export function TextButton({
  label,
  accessibilityLabel,
  onPress,
  look,
  confirms = false,
  disabled,
  buttonRef,
  shortcut,
  dataSet,
  theme,
}: TextButtonProps): ReactElement {
  const styles = useStyles(theme);

  return (
    <Hoverable
      ref={buttonRef}
      dataSet={dataSet}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[styles.button, disabled && styles.disabled]}
      onPress={onPress}
    >
      {({ hovered, pressed }) => {
        const shown = textButtonLook(look, confirms, hovered);
        const color = styles.labels[shown];

        return (
          <>
            <View style={[styles.box, styles[shown]]}>
              <TintLayer
                color={color}
                hovered={hovered}
                pressed={pressed}
                filled={look === "plain"}
              />
              <Text selectable={false} numberOfLines={1} style={[styles.text, { color }]}>
                {label}
              </Text>
            </View>
            <ShortcutTip
              shortcut={shortcut}
              resting={hovered && !pressed}
              style={styles.tip}
              theme={theme}
            />
          </>
        );
      }}
    </Hoverable>
  );
}
