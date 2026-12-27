import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext } from "react";
import { Text, View } from "react-native";

import type { Reply } from "../shared/replies";
import type { ListFocus, ListPlace } from "./list-focus";
import { paseoMonospace, useListedStyles } from "./listed-styles";
import { PendingReply } from "./pending-reply";
import { replyDescribed } from "./pending-said";
import { PullThreadsContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import type { Questions } from "./questions";
import { repliedOn } from "./replies-listed";
import type { RepliesListed } from "./replies-listed";
import { RepliesContext, replyKey } from "./replying";
import type { Replies } from "./replying";
import { lineSaid } from "./thread-listing";
import { onlyHereMark, starterOf, startOf, threadStart } from "./thread-said";
import { unsavedId } from "./unsaved";
import { UnsavedRow } from "./unsaved-row";
import type { GoingOn } from "./unsaved-row";

interface RepliedProps {
  // The thread a reply's to, over the first of those to it.
  to: ListedThread;
  // How wide the column of the lines' numbers is.
  numbers: number;
  theme: PluginTheme;
}

// Where the thread is that a reply's to, how that starts, and that it's changed only here, where it is.
function Replied({ to, numbers, theme }: RepliedProps): ReactElement {
  const styles = useListedStyles(theme);
  const mark = onlyHereMark(to.place);

  return (
    <View style={styles.line}>
      <View dataSet={paseoMonospace}>
        <Text style={[styles.number, { minWidth: numbers }]}>{lineSaid(to)}</Text>
      </View>
      <Text numberOfLines={1} style={styles.start}>
        <Text style={styles.author}>{starterOf(to.thread)}</Text> {threadStart(to.thread)}
      </Text>
      {mark === undefined ? null : <Text style={styles.quiet}>{mark}</Text>}
    </View>
  );
}

// What the review calls the replies to threads the pull request no longer has, which can still be edited
// and deleted.
const gone = "Its thread is gone";

interface ReviewRepliesProps extends GoingOn {
  listed: RepliesListed;
  // The places in the review after its message, in their order, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  questions: Questions;
  // Shows the reply under its thread, in the diff that has its line.
  onShow: PullThreads["onShow"];
  // Discards the review, once confirmed.
  onDiscard: () => void;
  // How wide the column of the lines' numbers is.
  numbers: number;
  theme: PluginTheme;
}

interface ListedReplyProps extends Omit<ReviewRepliesProps, "listed" | "onShow" | "numbers"> {
  reply: Reply;
  replies: Replies;
  // Shows it in its diff, where one can.
  onShowReply: (() => void) | undefined;
  // What's over what it says.
  children: ReactNode;
}

// A reply pending, or the one being written.
function ListedReply(props: ListedReplyProps): ReactElement {
  const { reply, children, theme } = props;
  const styles = useListedStyles(theme);
  const threads = useContext(PullThreadsContext);

  return reply.id === unsavedId ? (
    <UnsavedRow described={replyDescribed(threads, reply.thread, { body: reply.body })} {...props}>
      {children}
      <Text numberOfLines={3} style={styles.body}>
        {startOf(reply.body)}
      </Text>
    </UnsavedRow>
  ) : (
    <PendingReply where="review" {...props} />
  );
}

// The replies pending, each under the file of the thread it's to, and who started that.
export function ReviewReplies({
  listed: { files, strays },
  onShow,
  numbers,
  ...listed
}: ReviewRepliesProps): ReactElement | null {
  const replies = useContext(RepliesContext);
  const { theme } = listed;
  const styles = useListedStyles(theme);

  // Shows the reply in the thread's diff, where one can.
  function showing(to: ListedThread, reply: number): (() => void) | undefined {
    return to.file === undefined
      ? undefined
      : () => {
          onShow(to, replyKey(reply));
        };
  }

  return replies === undefined ? null : (
    <>
      {files.map(({ path, replies: pending }) => (
        <View key={path} role="list" accessibilityLabel={repliedOn(path)} style={styles.file}>
          <Text style={styles.path}>{repliedOn(path)}</Text>
          {pending.map(({ reply, to, isFirst }) => (
            <ListedReply
              key={reply.id}
              reply={reply}
              onShowReply={showing(to, reply.id)}
              replies={replies}
              {...listed}
            >
              {isFirst ? <Replied to={to} numbers={numbers} theme={theme} /> : null}
            </ListedReply>
          ))}
        </View>
      ))}
      {strays.length === 0 ? null : (
        <View role="list" accessibilityLabel={gone} style={styles.file}>
          <Text style={styles.path}>{gone}</Text>
          {strays.map((reply) => (
            <ListedReply
              key={reply.id}
              reply={reply}
              onShowReply={undefined}
              replies={replies}
              {...listed}
            >
              {null}
            </ListedReply>
          ))}
        </View>
      )}
    </>
  );
}
