// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";
import { ButtonRoomContext } from "./sidebar-look";

function stylesOf(theme: PluginTheme, fonts: FontSizes, room: number) {
  return StyleSheet.create({
    overview: {
      backgroundColor: theme.colors.surface1,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    part: { gap: 8, paddingLeft: 12 + room, paddingRight: 12, paddingVertical: 8 },
    title: { flexDirection: "row", alignItems: "center", gap: 8 },
    name: {
      flexShrink: 1,
      fontSize: fonts.text,
      fontWeight: "600",
      color: theme.colors.foreground,
    },
    // The pull request's number, after its title.
    number: { fontWeight: "400", color: theme.colors.foregroundMuted },
    author: { fontSize: fonts.small, fontWeight: "600", color: theme.colors.foreground },
    did: { flexShrink: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted },
  });
}

// What a pull request's overview looks like, over its diffs, as a commit's bar does.
export function useOverviewStyles(theme: PluginTheme): ReturnType<typeof stylesOf> {
  const fonts = useContext(FontSizesContext);
  const room = useContext(ButtonRoomContext);

  return useMemo(() => stylesOf(theme, fonts, room), [theme, fonts, room]);
}
