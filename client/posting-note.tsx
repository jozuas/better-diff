import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import type { Attempts } from "./post-attempts";
import { progressSaid } from "./posting-progress";
import { PullReadContext } from "./pull-context";

interface PostingNoteProps {
  attempts: Pick<Attempts, "isPosting" | "settled" | "unchecked">;
  theme: PluginTheme;
}

// While the review's being posted, though it's closed, what says so, or that it's being found out
// whether it was, or can't be. It's cut short before what's beside it is, but for its start.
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
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        flexShrink: 1000,
        minWidth: 120,
      }}
    >
      {attempts.unchecked === undefined ? (
        <ActivityIndicator size={fonts.small} color={theme.colors.foregroundMuted} />
      ) : null}
      <Text selectable={false} numberOfLines={1} style={style}>
        {said}
      </Text>
    </View>
  );
}
