import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId } from "react";
import { View } from "react-native";

import { useCommentStyles } from "./comment-styles";
import { fileBar, KeyboardFocusContext } from "./focus";
import { FontSizesContext, textPadding } from "./fonts";
import { commentsMark, usePageMenu } from "./keyboard";
import { lineMark } from "./marked";
import { PullThreadCard } from "./pull-thread";
import { quotesAll } from "./quoted-lines";
import { ReviewContext } from "./review-context";
import type { ThreadOnFile } from "./under-line";

interface FileThreadsProps {
  threads: readonly ThreadOnFile[];
  // Its file's index in the view.
  fileIndex: number;
  // Whether the diff under them is side by side, whose text starts further left.
  sideBySide: boolean;
  theme: PluginTheme;
}

// The pull request's threads on a file as a whole, over the lines of its diff, in the order they were
// started, from where the lines' text starts. Pressing the pointer in them, or a right click, is theirs,
// as under a line.
export function FileThreads({
  threads,
  fileIndex,
  sideBySide,
  theme,
}: FileThreadsProps): ReactElement | null {
  const review = useContext(ReviewContext);
  const focus = useContext(KeyboardFocusContext);
  const fonts = useContext(FontSizesContext);
  const styles = useCommentStyles(theme);
  const id = useId();

  usePageMenu(id);

  return review === undefined ? null : (
    <View
      nativeID={id}
      dataSet={{ ...commentsMark, ...lineMark(0) }}
      style={[styles.thread, { paddingLeft: (sideBySide ? 1 : 2) * fonts.number + textPadding }]}
    >
      {threads.map((on) => (
        <PullThreadCard
          key={on.thread.id}
          on={on}
          review={review}
          onLines={() => {
            focus.toBarAt([fileIndex, fileBar]);
          }}
          lines={undefined}
          quotes={quotesAll}
          theme={theme}
        />
      ))}
    </View>
  );
}
