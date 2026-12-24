// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";

function stylesOf(theme: PluginTheme, fonts: FontSizes) {
  return StyleSheet.create({
    // Under the line, from where its text starts.
    thread: { gap: 6, maxWidth: 760, paddingTop: 4, paddingBottom: 8, paddingRight: 12 },
    box: {
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderWidth: 1,
      borderRadius: 6,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
    },
    // The box, rather than the input in it, shows it has focus.
    focused: { borderColor: theme.colors.accent },
    header: { flexDirection: "row", alignItems: "center", gap: 4 },
    // As GitHub marks a comment of a review not yet submitted, in a pill as large to its text.
    pending: {
      marginRight: "auto",
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderWidth: 1,
      borderRadius: fonts.button,
      borderColor: theme.colors.statusWarning,
      fontSize: fonts.small,
      fontWeight: "600",
      color: theme.colors.statusWarning,
    },
    // Which lines a comment on several is on.
    range: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    body: { fontSize: fonts.commentText, color: theme.colors.foreground },
    input: {
      minHeight: Math.round(3.5 * fonts.commentText),
      padding: 0,
      fontSize: fonts.commentText,
      color: theme.colors.foreground,
      outlineWidth: 0,
    },
    buttons: { flexDirection: "row", justifyContent: "flex-end", gap: 6 },
  });
}

// What a comment looks like under its line, and where one's written.
export function useCommentStyles(theme: PluginTheme): ReturnType<typeof stylesOf> {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
