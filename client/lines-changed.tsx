import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Text } from "react-native";

import type { LineChange } from "../shared/placing";
import { useCommentStyles } from "./comment-styles";
import { OriginalLines } from "./original-lines";
import type { Quotes } from "./quoted-lines";
import { changeSaid } from "./review-text";

export interface LinesChangedProps {
  // How the lines a comment was made on have changed since, if they have, and which of them show.
  change: LineChange | undefined;
  quotes: Quotes;
  theme: PluginTheme;
}

// With a comment that's on what's in the place of the lines it was made on, that they've changed since,
// and those lines, where the diff doesn't have them over it.
export function LinesChanged({ change, quotes, theme }: LinesChangedProps): ReactElement | null {
  const styles = useCommentStyles(theme);

  return change === undefined ? null : (
    <>
      <Text style={styles.note}>{changeSaid(change)}</Text>
      <OriginalLines lines={quotes(change.was)} theme={theme} />
    </>
  );
}
