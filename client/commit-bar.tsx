import type { PluginTheme } from "@getpaseo/plugin";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { SelectedCommit } from "./comparison";
import { FontSizesContext } from "./fonts";
import { IconButton } from "./icon-button";
import { notice } from "./notice";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        bar: {
          gap: 4,
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: theme.colors.surface1,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        },
        message: { fontSize: fonts.text, color: theme.colors.foreground },
        details: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
        detail: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
      }),
    [theme, fonts],
  );
}

interface CommitBarProps {
  commit: SelectedCommit;
  theme: PluginTheme;
}

// The commit selected, above its files' diffs: its whole message, its author, when it was
// committed, and its hash, with a button that copies it and then, for a moment, says it has, after
// it, where nothing covers it.
export function CommitBar({ commit, theme }: CommitBarProps): ReactElement {
  const styles = useStyles(theme);
  const toast = useToast();
  // The hash last copied, while the button says it's copied.
  const [copied, setCopied] = useState<string>();
  const copiedNotice = useMemo(() => notice(setCopied), []);

  useEffect(() => copiedNotice.dispose, [copiedNotice]);

  const saysCopied = copied === commit.hash;

  const copy = useMutation({
    mutationFn: copyText,
    onSuccess: (_, hash) => {
      copiedNotice.show(hash);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (
    <View role="group" accessibilityLabel={`Commit ${commit.short}`} style={styles.bar}>
      <Text selectable style={styles.message}>
        {commit.message}
      </Text>
      <View style={styles.details}>
        <Text style={styles.detail}>{commit.author}</Text>
        <Text style={styles.detail}>{new Date(commit.committed * 1000).toLocaleString()}</Text>
        <Text selectable style={styles.detail}>
          {commit.hash}
        </Text>
        <IconButton
          label="Copy commit hash"
          name="Copy commit hash"
          icon={saysCopied ? "Check" : "Copy"}
          onPress={() => {
            copy.mutate(commit.hash);
          }}
          theme={theme}
        />
        <Text accessibilityLiveRegion="polite" style={styles.detail}>
          {saysCopied ? "Copied" : ""}
        </Text>
      </View>
    </View>
  );
}
