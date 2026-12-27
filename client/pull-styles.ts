// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { monospace } from "./diff-styles";
import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";

// How wide the space after a row's text is.
export const rowEnd = 12;

// How wide a focus ring is, inside what it's around.
const ring = 2;

function stylesOf(theme: PluginTheme, fonts: FontSizes) {
  return StyleSheet.create({
    tab: { flex: 1 },
    list: { flex: 1 },
    listed: { paddingVertical: 8 },
    // As tall as the bar Commits has there, with a line under it, over which its tip shows.
    band: {
      zIndex: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    title: { borderRadius: 6 },
    titleFace: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: fonts.button,
      paddingHorizontal: 6,
      borderRadius: 6,
      overflow: "hidden",
    },
    number: { flexShrink: 0, fontSize: fonts.text, color: theme.colors.foregroundMuted },
    titleText: {
      flexShrink: 1,
      fontSize: fonts.text,
      fontWeight: "600",
      color: theme.colors.foreground,
    },
    tip: { left: 0, right: "auto" },
    // At the title's end, which is cut short for it while it shows, within its focus ring.
    titleLink: {
      position: "absolute",
      top: 9,
      bottom: 9,
      right: 13,
      justifyContent: "center",
      paddingHorizontal: 5,
    },
    // What there is to say in place of a list.
    instead: {
      paddingHorizontal: 16,
      paddingVertical: 4,
      fontSize: fonts.text,
      color: theme.colors.foregroundMuted,
    },
    actions: { flexDirection: "row", paddingHorizontal: 10, paddingTop: 4, paddingBottom: 8 },
    // Why the pull request can't be read, over what was read of it before.
    notice: {
      gap: 6,
      marginHorizontal: 10,
      marginBottom: 12,
      padding: 10,
      borderWidth: 1,
      borderRadius: 6,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
    },
    since: { marginHorizontal: 10, marginBottom: 12 },
    noticeSaid: { fontSize: fonts.text, fontWeight: "600", color: theme.colors.statusWarning },
    advice: { fontSize: fonts.small, color: theme.colors.foreground },
    command: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingLeft: 8,
      borderRadius: 4,
      backgroundColor: theme.colors.surface2,
    },
    commandText: { flex: 1, paddingVertical: 6 },
    commandFace: {
      fontFamily: monospace,
      fontSize: fonts.small,
      color: theme.colors.foreground,
    },
    retry: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    noticeButton: { borderRadius: 6 },
    noticeFace: {
      height: fonts.button,
      justifyContent: "center",
      paddingHorizontal: fonts.buttonPadding,
      borderRadius: 6,
      overflow: "hidden",
    },
    noticeLabel: { fontSize: fonts.small, color: theme.colors.foreground },
    disabled: { opacity: 0.5 },
    // Not in the theme's accent, which some dark themes have too dark to read.
    page: {
      fontSize: fonts.small,
      color: theme.colors.foreground,
      textDecorationLine: "underline",
    },
    // A row, of a thread or a review, from where the headings' text starts, its first line level with the
    // buttons at its end.
    row: {
      paddingLeft: 16,
      paddingRight: rowEnd,
      paddingTop: ring + Math.round((fonts.button - 1.25 * fonts.small) / 2),
      paddingBottom: 6,
    },
    face: { gap: 2 },
    // Over the rows after it, as its tip shows over them.
    over: { zIndex: 1 },
    plain: { backgroundColor: theme.colors.surface0 },
    hovered: { backgroundColor: theme.colors.surface1 },
    current: { backgroundColor: theme.colors.surface2 },
    line: { flexDirection: "row", alignItems: "center", gap: 8 },
    // Over what's under it, as its tip is.
    place: { zIndex: 1, flexDirection: "row" },
    marks: { flexDirection: "row", flexWrap: "wrap", columnGap: 8, rowGap: 4 },
    muted: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    // What's in it shows as one text, whose parts there's no room for are cut from its start on.
    where: { flexShrink: 1, flexDirection: "row", overflow: "hidden" },
    cut: { flexShrink: 1 },
    kept: { flexShrink: 0 },
    mark: {
      flexShrink: 0,
      fontSize: fonts.small,
      fontWeight: "600",
      color: theme.colors.foregroundMuted,
    },
    body: { fontSize: fonts.text, color: theme.colors.foreground },
    author: { fontWeight: "600" },
    // What a reviewer did, whole beside a long name, which is cut short for it.
    verdict: { flexDirection: "row", gap: 4 },
    reviewer: {
      flexShrink: 1,
      fontSize: fonts.small,
      fontWeight: "600",
      color: theme.colors.foreground,
    },
    said: {
      flexShrink: 0,
      maxWidth: "70%",
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
    // A dot within the text, as high as the middle of its letters.
    fresh: {
      width: 6,
      height: 6,
      marginRight: 5,
      marginBottom: 2,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
    reply: { flex: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    count: { flexShrink: 0, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    // At the end of a row's first line, which is cut short for them while they show, within its focus ring.
    buttons: {
      position: "absolute",
      top: ring,
      right: 0,
      height: fonts.button,
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      paddingHorizontal: 6,
    },
    unseen: { opacity: 0 },
    // What a row unfolds to, under it.
    unfolded: { gap: 8, paddingLeft: 16, paddingRight: 12, paddingBottom: 8 },
    hunk: {
      padding: 8,
      borderRadius: 4,
      fontFamily: monospace,
      fontSize: fonts.code,
      color: theme.colors.foregroundMuted,
      backgroundColor: theme.colors.surface2,
    },
    replies: { paddingLeft: 16, paddingRight: 12 },
  });
}

export type PullStyles = ReturnType<typeof stylesOf>;

// What the pull request's tab looks like.
export function usePullStyles(theme: PluginTheme): PullStyles {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
