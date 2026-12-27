import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { Text, View } from "react-native";

import type { PullThread, ThreadComment } from "../shared/pull-threads";
import { Ago } from "./ago-label";
import { Author } from "./author";
import { useCommentStyles } from "./comment-styles";
import { CommentText } from "./comment-text";
import { hiddenSaid } from "./thread-said";

interface BodyProps {
  comment: ThreadComment;
  theme: PluginTheme;
}

// What the comment says, or of one hidden on GitHub, only that it is, and why.
function Body({ comment: { hidden, body }, theme }: BodyProps): ReactElement {
  const styles = useCommentStyles(theme);

  return hidden === null ? (
    <CommentText theme={theme}>{body}</CommentText>
  ) : (
    <Text style={styles.hidden}>{hiddenSaid(hidden)}</Text>
  );
}

interface SaidProps extends BodyProps {
  // What's beside who wrote it, if anything.
  children?: ReactNode;
}

// A comment of a thread on GitHub: who wrote it, how long ago, and what it says.
function Said({ comment, children, theme }: SaidProps): ReactElement {
  const styles = useCommentStyles(theme);

  return (
    <View style={styles.said}>
      <View style={styles.saidBy}>
        <Author comment={comment} theme={theme} />
        <Ago since={comment.written} theme={theme} />
        {children}
      </View>
      <Body comment={comment} theme={theme} />
    </View>
  );
}

interface ThreadCommentsProps {
  thread: PullThread;
  // What's beside who started the thread.
  children?: ReactNode;
  theme: PluginTheme;
}

// The thread's comments on GitHub, from the first.
export function ThreadComments({
  thread: { comments },
  children,
  theme,
}: ThreadCommentsProps): ReactElement {
  const styles = useCommentStyles(theme);
  const [first, ...answers] = comments;

  return (
    <View style={styles.comments}>
      {first === undefined ? null : (
        <Said comment={first} theme={theme}>
          {children}
        </Said>
      )}
      {answers.map((comment) => (
        <Said key={comment.id} comment={comment} theme={theme} />
      ))}
    </View>
  );
}
