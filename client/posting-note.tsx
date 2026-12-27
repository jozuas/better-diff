import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import type { Attempts } from "./post-attempts";
import { progressSaid } from "./posting-said";
import { PullReadContext } from "./pull-context";

interface PostingNoteProps {
  attempts: Pick<Attempts, "isPosting" | "settled">;
  theme: PluginTheme;
}

// While the review's being posted, though it's closed, what says so, or that it's being found out
// whether it was.
export function PostingNote({ attempts, theme }: PostingNoteProps): ReactElement | null {
  const { pullRequest } = useContext(PullReadContext);
  const fonts = useContext(FontSizesContext);

  const style = useMemo(
    () => ({ flexShrink: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted }),
    [theme, fonts],
  );

  const said = progressSaid(pullRequest, attempts);

  return said === undefined ? null : (
    <View
      role="status"
      style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}
    >
      <ActivityIndicator size={fonts.small} color={theme.colors.foregroundMuted} />
      <Text selectable={false} numberOfLines={1} style={style}>
        {said}
      </Text>
    </View>
  );
}
