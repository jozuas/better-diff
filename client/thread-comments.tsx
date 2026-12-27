import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import type { PullThread, ThreadComment } from "../shared/pull-threads";
import { Ago } from "./ago-label";
import { Author } from "./author";
import { useCommentStyles } from "./comment-styles";
import { CommentText } from "./comment-text";
import { focusAround } from "./focus-return";
import { FontSizesContext } from "./fonts";
import { chordOf } from "./keymap";
import { betweenSaid, commentsShown, cutTo, showsWhole } from "./long-threads";
import { PullReadContext } from "./pull-context";
import { shortcutText } from "./shortcuts";
import { replacedIn } from "./suggestions";
import { TextButton } from "./text-button";
import { hiddenSaid } from "./thread-said";
import { lastWordOf, newIn } from "./thread-turns";
import { onMac } from "./web";

interface MoreButtonProps {
  label: string;
  onPress: () => void;
  theme: PluginTheme;
}

// Shows more of the thread it's in, which focus goes to, as it's gone then.
function MoreButton({ label, onPress, theme }: MoreButtonProps): ReactElement {
  const styles = useCommentStyles(theme);

  return (
    <View style={styles.more}>
      <TextButton
        label={label}
        accessibilityLabel={label}
        look="quiet"
        disabled={false}
        onPress={() => {
          focusAround();
          onPress();
        }}
        shortcut={shortcutText(chordOf("thread", "unfold", onMac()), onMac())}
        theme={theme}
      />
    </View>
  );
}

// What's been unfolded of a thread's comments, and what unfolds more, by its ID, and hears whether one
// shows cut short.
export interface Unfolding {
  unfolded: ReadonlySet<string>;
  onUnfold: (ids: readonly string[]) => void;
  onCut: (comment: string, isCut: boolean) => void;
}

interface LongProps {
  comment: string;
  // Whether it shows whole, however long it is.
  isWhole: boolean;
  unfolding: Unfolding | undefined;
  children: ReactNode;
  theme: PluginTheme;
}

// What a comment says, cut short where it's long, over what shows the rest.
function Long({ comment, isWhole, unfolding, children, theme }: LongProps): ReactElement {
  const styles = useCommentStyles(theme);
  const { codeLine } = useContext(FontSizesContext);
  const [height, setHeight] = useState<number>();
  const { maxHeight, isCut } = cutTo(height, codeLine, isWhole);
  const onCut = unfolding?.onCut;

  useEffect(() => {
    onCut?.(comment, isCut);

    return () => {
      onCut?.(comment, false);
    };
  }, [comment, isCut, onCut]);

  return (
    <View>
      <View style={[styles.cut, { maxHeight }]}>
        <View
          onLayout={({ nativeEvent }) => {
            setHeight(nativeEvent.layout.height);
          }}
        >
          {children}
        </View>
      </View>
      {isCut ? (
        <MoreButton
          label="Show more"
          onPress={() => {
            unfolding?.onUnfold([comment]);
          }}
          theme={theme}
        />
      ) : null}
    </View>
  );
}

interface SaidProps extends Pick<LongProps, "isWhole" | "unfolding" | "theme"> {
  comment: ThreadComment;
  // The lines that a change suggested in it replaces.
  replaced: readonly string[];
  // What's beside who wrote it, if anything.
  children: ReactNode;
}

// What the comment says, or of one hidden on GitHub, only that it is, and why.
function Body({ comment, replaced, theme, ...long }: Omit<SaidProps, "children">): ReactElement {
  const styles = useCommentStyles(theme);

  return comment.hidden === null ? (
    <Long comment={comment.id} theme={theme} {...long}>
      <CommentText id={comment.id} replaced={replaced} theme={theme}>
        {comment.body}
      </CommentText>
    </Long>
  ) : (
    <Text style={styles.hidden}>{hiddenSaid(comment.hidden)}</Text>
  );
}

// A comment of a thread on GitHub: who wrote it, how long ago, and what it says.
function Said({ children, ...said }: SaidProps): ReactElement {
  const { comment, theme } = said;
  const styles = useCommentStyles(theme);

  return (
    <View style={styles.said}>
      <View style={styles.saidBy}>
        <Author comment={comment} theme={theme} />
        <Ago since={comment.written} theme={theme} />
        {children}
      </View>
      <Body {...said} />
    </View>
  );
}

// The comments of the thread that are new to the viewer.
function useNew(thread: PullThread): readonly ThreadComment[] {
  const { read } = useContext(PullReadContext);

  return useMemo(
    () => (read === undefined ? [] : newIn(thread, read.viewer, lastWordOf(read))),
    [thread, read],
  );
}

interface ThreadCommentsProps {
  thread: PullThread;
  // What's beside who started the thread.
  children?: ReactNode;
  // What a long thread leaves some of them out by, and cuts long ones short: undefined for none of that.
  unfolding?: Unfolding | undefined;
  theme: PluginTheme;
}

// The thread's comments on GitHub, from the first, with what shows those a long one leaves out in their
// place.
export function ThreadComments({
  thread,
  children,
  unfolding,
  theme,
}: ThreadCommentsProps): ReactElement {
  const styles = useCommentStyles(theme);
  const fresh = useNew(thread);
  const replaced = useMemo(() => replacedIn(thread), [thread]);
  const shown = commentsShown(thread, unfolding?.unfolded);

  function said(comment: ThreadComment): ReactElement {
    return (
      <Said
        key={comment.id}
        comment={comment}
        replaced={replaced}
        isWhole={showsWhole(comment, fresh, unfolding?.unfolded)}
        unfolding={unfolding}
        theme={theme}
      >
        {comment === thread.comments[0] ? children : null}
      </Said>
    );
  }

  const between =
    shown.between.length === 0
      ? []
      : [
          <MoreButton
            key={thread.id}
            label={betweenSaid(shown, fresh)}
            onPress={() => {
              unfolding?.onUnfold([thread.id]);
            }}
            theme={theme}
          />,
        ];

  return (
    <View style={styles.comments}>
      {[...shown.before.map(said), ...between, ...shown.after.map(said)]}
    </View>
  );
}
