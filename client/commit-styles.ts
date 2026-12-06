// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";

// The styles of the rows of the sidebar's groups of commits.
function stylesOf(theme: PluginTheme, fonts: FontSizes) {
  return StyleSheet.create({
    line: { flexDirection: "row", alignItems: "center", gap: 8 },
    // A commit's row: its subject over a line of its author, its age and its hash, taller than a
    // file's row by the second line.
    commit: { paddingVertical: 5, gap: 2 },
    facts: { flexDirection: "row", alignItems: "center", gap: 4 },
    subject: { flexGrow: 1, flexShrink: 1 },
    // Cut short at its end, where its line has no room for all of it.
    author: { flexShrink: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    detail: { flexShrink: 0, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    // At its line's end, so the commits' hashes line up at their ends, and apart from the age
    // before it where a name cut short leaves the line no room to spare.
    hash: {
      flexShrink: 0,
      marginLeft: "auto",
      paddingLeft: 8,
      fontSize: fonts.small,
      fontVariant: ["tabular-nums"],
      color: theme.colors.foregroundMuted,
    },
    more: { fontSize: fonts.text, color: theme.colors.foregroundMuted },
    // All the room under the bar.
    pane: { flex: 1 },
    groups: { paddingVertical: 8 },
    // Apart from the groups under it, as they're apart from each other.
    uncommitted: { marginBottom: 12 },
  });
}

export type CommitStyles = ReturnType<typeof stylesOf>;

export function useCommitStyles(theme: PluginTheme): CommitStyles {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
