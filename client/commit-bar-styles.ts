// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { monospace } from "./diff-styles";
import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";
import { ButtonRoomContext } from "./sidebar-look";

// The styles of the bars above the committed files' diffs, which say what they're the files of.
function stylesOf(theme: PluginTheme, fonts: FontSizes, room: number) {
  // The height of a fact's row, which the copy button's overhangs, rather than making its row
  // taller than the others.
  const factLine = Math.round(1.5 * fonts.small);

  return StyleSheet.create({
    bar: {
      gap: 8,
      paddingLeft: 12 + room,
      paddingRight: 12,
      paddingVertical: 8,
      backgroundColor: theme.colors.surface1,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    message: {
      fontFamily: monospace,
      fontSize: fonts.code,
      lineHeight: fonts.codeLine,
      color: theme.colors.foreground,
    },
    range: { fontSize: fonts.text, color: theme.colors.foreground },
    // With what's said at its end under the rest, once that has less room than most need.
    oneLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 12,
      rowGap: 2,
    },
    pull: { flexDirection: "row", flexGrow: 1, flexShrink: 1, flexBasis: 18 * fonts.text },
    // What's cut short for what's whole beside it.
    cut: { flexShrink: 1 },
    whole: { flexShrink: 0, maxWidth: "100%" },
    behind: { flexShrink: 0, fontSize: fonts.small, color: theme.colors.statusWarning },
    warning: { color: theme.colors.statusWarning },
    // In place of a pull request's title, until it's read.
    reading: { fontSize: fonts.text, color: theme.colors.foregroundMuted },
    subject: { fontWeight: "600" },
    trailers: { color: theme.colors.foregroundMuted },
    // A range's commits, one to a line.
    commits: { gap: 2 },
    commit: {
      fontFamily: monospace,
      fontSize: fonts.code,
      lineHeight: fonts.codeLine,
      color: theme.colors.foreground,
    },
    facts: { gap: 4 },
    fact: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    // As wide as the longest label, Committed, at any size.
    label: {
      width: 6 * fonts.small,
      flexShrink: 0,
      fontSize: fonts.small,
      lineHeight: factLine,
      color: theme.colors.foregroundMuted,
    },
    value: {
      flexShrink: 1,
      fontSize: fonts.small,
      lineHeight: factLine,
      color: theme.colors.foreground,
    },
    // What's said, and what else shows that it leads to, after it, or under it.
    leads: { flexShrink: 1, flexDirection: "row", flexWrap: "wrap" },
    // Links to other pull requests, one to a line.
    others: { flexShrink: 1, alignItems: "flex-start" },
    link: { borderRadius: 4 },
    linkText: {
      fontSize: fonts.small,
      lineHeight: factLine,
      color: theme.colors.foreground,
      textDecorationLine: "underline",
    },
    linkOver: { color: theme.colors.foregroundMuted },
    copy: { marginVertical: (factLine - fonts.button) / 2 },
    copied: {
      fontSize: fonts.small,
      lineHeight: factLine,
      color: theme.colors.foregroundMuted,
    },
    lines: { fontWeight: "600" },
    added: { color: theme.colors.statusSuccess },
    removed: { color: theme.colors.statusDanger },
  });
}

export type BarStyles = ReturnType<typeof stylesOf>;

export function useBarStyles(theme: PluginTheme): BarStyles {
  const fonts = useContext(FontSizesContext);
  const room = useContext(ButtonRoomContext);

  return useMemo(() => stylesOf(theme, fonts, room), [theme, fonts, room]);
}
