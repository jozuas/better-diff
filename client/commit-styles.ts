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
    // The subject keeps half the row at least.
    subject: { flexGrow: 1, flexShrink: 1, minWidth: "50%" },
    // Cut short at its end before the subject is.
    author: { flexShrink: 100, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    detail: { flexShrink: 0, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    more: { fontSize: fonts.text, color: theme.colors.foregroundMuted },
    // All the room under the tabs.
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
