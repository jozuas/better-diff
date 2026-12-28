import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext } from "react";
import { Text } from "react-native";

import { useCommentStyles } from "./comment-styles";
import { RangeLabel } from "./pending-card";
import { isBehind, PullApartContext } from "./pull-apart";
import { ThreadLink } from "./thread-link";
import { onFileSaid } from "./thread-listing";
import { markOf } from "./thread-said";
import type { ShownOn } from "./under-line";

export interface MarksProps {
  on: ShownOn;
  // The ID of what the link to the thread is in.
  link: string;
  theme: PluginTheme;
}

// Which lines the thread's on, where they're several, or that it's on the file, how they've changed
// since, where they have, and a link to it on GitHub.
export function Marks({ on: { thread, place, target }, link, theme }: MarksProps): ReactElement {
  const styles = useCommentStyles(theme);
  const mark = markOf(thread, place, isBehind(useContext(PullApartContext)));

  return (
    <>
      {target === undefined ? (
        <Text style={styles.range}>{onFileSaid}</Text>
      ) : (
        <RangeLabel target={target} theme={theme} />
      )}
      {mark === undefined ? null : <Text style={styles.outdated}>{mark}</Text>}
      <ThreadLink id={link} thread={thread} theme={theme} />
    </>
  );
}
