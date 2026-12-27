// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";

// Paseo sets its UI font on everything in the app but what's marked data-pmono.
export const paseoMonospace = { pmono: "" };

const monospace =
  "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";

function stylesOf(theme: PluginTheme, fonts: FontSizes) {
  return StyleSheet.create({
    file: { paddingVertical: 4 },
    path: {
      paddingHorizontal: 12,
      paddingVertical: 4,
      fontSize: fonts.small,
      fontWeight: "600",
      color: theme.colors.foreground,
    },
    // What's headed so, with what's at its end.
    heading: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      paddingRight: 12,
    },
    // Where there's no room for what its last button asks, the rest is under that, so that it's still where
    // it was pressed. Reversed, what ends is at the top.
    row: {
      flexDirection: "row",
      flexWrap: "wrap-reverse",
      alignItems: "flex-end",
      justifyContent: "flex-end",
      gap: 2,
      paddingRight: 8,
    },
    // One that says what it does, among those with icons.
    button: { alignSelf: "center" },
    link: { flex: 1, borderRadius: 4, overflow: "hidden" },
    content: { gap: 2, paddingLeft: 12, paddingRight: 4, paddingVertical: 4 },
    hovered: { backgroundColor: theme.colors.surface2 },
    line: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    number: {
      minWidth: fonts.number - 8,
      fontFamily: monospace,
      fontSize: fonts.code,
      color: theme.colors.foregroundMuted,
    },
    code: {
      flex: 1,
      fontFamily: monospace,
      fontSize: fonts.code,
      color: theme.colors.foregroundMuted,
    },
    body: { fontSize: fonts.commentText, color: theme.colors.foreground },
    // What there is to say of where a comment goes on the pull request.
    note: { fontSize: fonts.small, color: theme.colors.statusWarning },
    // The same, where the review's to go to an agent first, and what has a line, after it.
    quiet: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    // What a reply's to, before what it says, and what's said of a comment's line in place of its text.
    start: { flex: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    author: { fontWeight: "600" },
    editor: { paddingHorizontal: 8, paddingVertical: 4 },
    pending: { fontSize: fonts.small, fontWeight: "600", color: theme.colors.statusWarning },
  });
}

export type ListedStyles = ReturnType<typeof stylesOf>;

// What the review lists looks like: comments and replies pending.
export function useListedStyles(theme: PluginTheme): ListedStyles {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
