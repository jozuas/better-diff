import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Text } from "react-native";

import type { ReviewComment } from "../shared/review";
import { isUnfinished } from "../shared/unfinished";
import { useListedStyles } from "./listed-styles";
import { unfinishedMark } from "./unfinished";

interface UnfinishedMarkProps {
  // Undefined for what's being written.
  pending?: Pick<ReviewComment, "unfinished">;
  theme: PluginTheme;
}

// Marks what the review lists that isn't finished, as it's not part of it.
export function UnfinishedMark({ pending, theme }: UnfinishedMarkProps): ReactElement | null {
  const styles = useListedStyles(theme);

  return pending === undefined || isUnfinished(pending) ? (
    <Text style={styles.pending}>{unfinishedMark}</Text>
  ) : null;
}
