import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext } from "react";
import { Text } from "react-native";

import type { ThreadComment } from "../shared/pull-threads";
import { useCommentStyles } from "./comment-styles";
import { PullReadContext } from "./pull-context";
import { authorOf, isBy } from "./thread-said";

interface AuthorProps {
  comment: Pick<ThreadComment, "author">;
  theme: PluginTheme;
}

// Who wrote the comment, and whether that's the viewer.
export function Author({ comment, theme }: AuthorProps): ReactElement {
  const styles = useCommentStyles(theme);
  const viewer = useContext(PullReadContext).read?.viewer;

  return (
    <Text style={styles.you}>
      <Text style={styles.author}>{authorOf(comment)}</Text>
      {isBy(comment, viewer) ? " (you)" : null}
    </Text>
  );
}
