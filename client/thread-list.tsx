import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { PullReadContext } from "./pull-context";
import type { PullRead } from "./pull-context";
import { pullNotice, pullTitle } from "./pull-said";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        list: { paddingVertical: 4, gap: 4 },
        heading: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12 },
        title: { fontSize: fonts.small, fontWeight: "600", color: theme.colors.foreground },
        notice: {
          paddingHorizontal: 12,
          fontSize: fonts.small,
          color: theme.colors.foregroundMuted,
        },
      }),
    [theme, fonts],
  );
}

interface TitleProps {
  pullRequest: NonNullable<PullRead["pullRequest"]>;
  read: PullRead["read"];
  theme: PluginTheme;
}

// What the pull request's called, with a link to it once its page is known.
function Title({ pullRequest, read, theme }: TitleProps): ReactElement {
  const styles = useStyles(theme);
  const title = <Text style={styles.title}>{pullTitle(pullRequest)}</Text>;

  return read === undefined ? title : <ExternalLink href={read.url}>{title}</ExternalLink>;
}

interface ThreadListProps {
  theme: PluginTheme;
}

// The branch's pull request, in the review after the comments pending, while it has one, and what
// keeps its threads from being read, or read again, and what to do about it.
export function ThreadList({ theme }: ThreadListProps): ReactElement | null {
  const pull = useContext(PullReadContext);
  const styles = useStyles(theme);
  const notice = pullNotice(pull);

  if (pull.pullRequest === undefined) {
    return null;
  }

  return (
    <View role="group" accessibilityLabel={pullTitle(pull.pullRequest)} style={styles.list}>
      <View style={styles.heading}>
        <Title pullRequest={pull.pullRequest} read={pull.read} theme={theme} />
      </View>
      {notice === undefined ? null : (
        <Text selectable style={styles.notice}>
          {notice}
        </Text>
      )}
    </View>
  );
}
