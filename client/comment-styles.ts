// Stryker disable all: this module imports react-native, which Vitest can't load.
import type { PluginTheme } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";

import { bareRoom, FontSizesContext } from "./fonts";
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
    // Its buttons, taller than what's beside them, take no more room than that.
    header: { flexDirection: "row", alignItems: "center", gap: 4, marginVertical: -4 },
    // The same, where the last button asks for confirmation. Where there's no room for what it asks, the
    // rest is under it, so that it's still where it was pressed.
    asking: { flexWrap: "wrap-reverse", justifyContent: "flex-end" },
    // What's not yet sent is on, and that it's not, beside its buttons.
    marks: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 60,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 4,
    },
    // The edge of what's not yet sent, by which it's told from what others see too, and what says so.
    unsent: { borderLeftWidth: 3, borderLeftColor: theme.colors.statusWarning },
    sent: {},
    pending: {
      flexShrink: 0,
      fontSize: fonts.small,
      fontWeight: "600",
      color: theme.colors.statusWarning,
    },
    // What there is to say of what comes of what's pending, under it.
    note: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    warning: { fontSize: fonts.small, color: theme.colors.statusWarning },
    // Which lines a comment on several is on.
    range: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    // The comments of a thread on GitHub, each of them, and who wrote it.
    comments: { gap: 12 },
    said: { gap: 2 },
    saidBy: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 8,
      rowGap: 2,
    },
    author: { fontSize: fonts.small, fontWeight: "600", color: theme.colors.foreground },
    // What's written, of a line at least, as Markdown shows a moment after what has it.
    text: { gap: 8, minHeight: fonts.codeLine },
    details: { gap: 4 },
    summary: { alignSelf: "flex-start", maxWidth: "100%", borderRadius: 4 },
    summaryRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    summaryText: {
      flexShrink: 1,
      fontSize: fonts.commentText,
      lineHeight: fonts.codeLine,
      fontWeight: "600",
      color: theme.colors.foreground,
    },
    // Under its summary's text.
    inDetails: { paddingLeft: fonts.buttonIcon + 4 },
    you: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    cut: { overflow: "hidden" },
    // Fades out what's cut short over it.
    more: {
      flexDirection: "row",
      marginLeft: -bareRoom,
      backgroundColor: theme.colors.surface1,
      boxShadow: `0 -6px 6px ${theme.colors.surface1}`,
    },
    hidden: { fontSize: fonts.commentText, color: theme.colors.foregroundMuted },
    // How a thread's lines have changed, in a pill.
    outdated: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderWidth: 1,
      borderRadius: fonts.button,
      borderColor: theme.colors.border,
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
    // Over a thread that's resolved, and all there is of one that's folded.
    fold: { flex: 1, borderRadius: 4 },
    foldRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    // The SVG would shrink with what's beside it. A View doesn't.
    chevron: { width: fonts.buttonIcon, height: fonts.buttonIcon },
    hovered: { opacity: 0.8 },
    // Cut short only once there's no room left for how the thread starts, which takes what this leaves.
    resolved: { flexShrink: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted },
    start: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
    // The replies pending to a thread.
    replies: { gap: 6 },
    // What replies to a thread, and resolves it, at its end.
    actions: { flexDirection: "row", flexWrap: "wrap", marginLeft: -bareRoom, marginBottom: -2 },
    // What's said of it, at the other end from those, or where they leave it no room, under them.
    besideActions: {
      flexGrow: 1,
      flexShrink: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      alignContent: "center",
      justifyContent: "flex-end",
      columnGap: 12,
      paddingLeft: bareRoom,
    },
    muted: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
    input: {
      minHeight: Math.round(3.5 * fonts.commentText),
      padding: 0,
      fontSize: fonts.commentText,
      color: theme.colors.foreground,
      outlineWidth: 0,
    },
    buttons: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 6,
    },
    // Beside the buttons, in what room they leave, or over them where that's too little to read.
    goes: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 180,
      fontSize: fonts.small,
      color: theme.colors.foregroundMuted,
    },
  });
}

// What a comment looks like under its line, and where one's written.
export function useCommentStyles(theme: PluginTheme): ReturnType<typeof stylesOf> {
  const fonts = useContext(FontSizesContext);

  return useMemo(() => stylesOf(theme, fonts), [theme, fonts]);
}
