// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";
import { sendMenuWidth } from "./send-choice";

function stylesOf(theme: PluginTheme, fonts: FontSizes) {
  const line = Math.round(1.4 * fonts.text);

  return StyleSheet.create({
    menu: { width: sendMenuWidth, gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
    field: {
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderWidth: 1,
      borderRadius: 6,
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.surface0,
    },
    // As tall as what's written, by a copy of it that isn't seen, up to some lines, which then
    // scroll.
    grows: { maxHeight: 6 * line, overflow: "hidden" },
    copy: { opacity: 0 },
    text: { fontSize: fonts.text, lineHeight: line, color: theme.colors.foreground },
    input: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      padding: 0,
      outlineWidth: 0,
    },
    muted: {
      paddingHorizontal: 8,
      paddingTop: 4,
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
    agents: { maxHeight: 10 * fonts.row },
    separator: { height: 1, marginVertical: 4, backgroundColor: theme.colors.border },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: fonts.fileIconGap,
      minHeight: fonts.row,
      paddingHorizontal: 8,
      borderRadius: 6,
    },
    highlighted: { backgroundColor: theme.colors.surface2 },
    icon: { width: fonts.fileIcon, height: fonts.fileIcon },
    label: { flexShrink: 1, fontSize: fonts.text, color: theme.colors.foreground },
    // The icon's colour too.
    disabled: { color: theme.colors.foregroundMuted },
    // On one line, which a long name is cut short for.
    detail: {
      flexShrink: 0,
      maxWidth: "70%",
      marginLeft: "auto",
      paddingLeft: 12,
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
  });
}

export type SendMenuStyles = ReturnType<typeof stylesOf>;

// How the menu that threads are sent to an agent from looks.
export function useSendMenuStyles(theme: PluginTheme): SendMenuStyles {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
