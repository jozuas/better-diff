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
    // At the bottom of the sidebar, as tall as its groups, up to half the sidebar, whatever the
    // files above it, so its rows stay where they are as a commit selected changes those.
    pane: {
      flexGrow: 0,
      flexShrink: 0,
      maxHeight: "50%",
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    groups: { paddingVertical: 8 },
  });
}

export type CommitStyles = ReturnType<typeof stylesOf>;

export function useCommitStyles(theme: PluginTheme): CommitStyles {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
