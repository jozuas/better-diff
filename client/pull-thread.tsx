import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useMemo, useRef } from "react";
import { Text, View } from "react-native";

import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { deleteReply } from "./actions";
import { useCommentStyles } from "./comment-styles";
import type { CommentTarget } from "./comments";
import { KeyboardFocusContext } from "./focus";
import { followLink } from "./follow-link";
import { describedBy } from "./handed";
import { ListShownContext } from "./hint-store";
import { hintsIn } from "./key-hints";
import { chordOf } from "./keymap";
import { OriginalLines } from "./original-lines";
import { PendingCard, RangeLabel } from "./pending-card";
import { PendingReplies } from "./pending-replies";
import { PullThreadsContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { threadKey } from "./pull-threads";
import { isReplying, RepliesContext, replyKey, showsFolded, startedInRow } from "./replying";
import type { Replies } from "./replying";
import type { Review } from "./review-context";
import { HandedTo, SendThread } from "./send-buttons";
import { SendsThreadsContext } from "./send-context";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { ThreadComments } from "./thread-comments";
import { ThreadFold } from "./thread-fold";
import { threadCommand } from "./thread-keys";
import { ThreadLink } from "./thread-link";
import { markOf, resolveLabel, threadLabel } from "./thread-said";
import type { ThreadOnLines } from "./under-line";
import { UnderLineBox } from "./under-line-box";
import { onMac } from "./web";

interface CardProps {
  on: ThreadOnLines;
  review: Review;
  // Moves focus back to the lines it's on.
  onLines: ((target: CommentTarget) => void) | undefined;
  theme: PluginTheme;
}

interface ShownProps extends CardProps {
  threads: PullThreads;
  replies: Replies;
}

interface RepliesShownProps extends ShownProps {
  // Moves focus to the thread.
  onThread: () => void;
}

// The replies pending to the thread, whose key that deletes one moves focus to the thread, and one
// being written.
function RepliesShown({
  on: { thread, target },
  onLines,
  replies,
  review,
  onThread,
  theme,
}: RepliesShownProps): ReactElement {
  const { addComment, backToComment } = useContext(KeyboardFocusContext);

  const focus = useMemo(
    () => ({ add: addComment, backTo: backToComment }),
    [addComment, backToComment],
  );

  return (
    <PendingReplies
      thread={thread.id}
      where="line"
      replies={replies}
      focus={focus}
      onThread={onThread}
      theme={theme}
    >
      {(reply: Reply) => (
        <PendingCard
          key={reply.id}
          shown={replyKey(reply.id)}
          label="Pending reply"
          body={reply.body}
          note={replies.noteOf(reply)}
          edit="Edit reply"
          face={deleteReply}
          review={review}
          onLines={() => {
            onLines?.(target);
          }}
          onEdit={() => {
            replies.onEdit(reply, "line");
          }}
          onDelete={() => {
            replies.onDelete(reply.id);
          }}
          onDeleted={onThread}
          onGone={onThread}
          theme={theme}
        />
      )}
    </PendingReplies>
  );
}

interface ButtonsProps {
  thread: PullThread;
  // Whether a new reply can be started.
  canReply: boolean;
  onReply: () => void;
  onResolve: () => void;
  onSend: () => void;
  // The ID of what's said of the agent it was sent to.
  sentTo: string;
  theme: PluginTheme;
}

// What replies to the thread, and what resolves it, or unresolves it, where GitHub lets the viewer,
// what sends it to an agent, and which it was sent to.
function Buttons({
  thread,
  canReply,
  onReply,
  onResolve,
  onSend,
  sentTo,
  theme,
}: ButtonsProps): ReactElement {
  const styles = useCommentStyles(theme);
  const resolve = resolveLabel(thread);

  return (
    <View style={styles.actions}>
      {canReply ? (
        <TextButton
          label="Reply"
          accessibilityLabel="Reply to thread"
          look="plain"
          disabled={false}
          onPress={onReply}
          shortcut={shortcutText(chordOf("thread", "reply", onMac()), onMac())}
          theme={theme}
        />
      ) : null}
      {thread.canResolve ? (
        <TextButton
          label={resolve}
          accessibilityLabel={`${resolve} thread`}
          look="plain"
          disabled={false}
          onPress={onResolve}
          shortcut={shortcutText(chordOf("thread", "resolve", onMac()), onMac())}
          theme={theme}
        />
      ) : null}
      <SendThread onSend={onSend} theme={theme} />
      <HandedTo id={sentTo} thread={thread} theme={theme} />
    </View>
  );
}

interface MarksProps extends Pick<ShownProps, "on" | "theme"> {
  // The ID of what the link to the thread is in.
  link: string;
}

// Which lines the thread's on, where they're several, how they've changed since, where they have, and a
// link to it on GitHub.
function Marks({ on: { thread, place, target }, link, theme }: MarksProps): ReactElement {
  const styles = useCommentStyles(theme);
  const mark = markOf(thread, place);

  return (
    <>
      <RangeLabel target={target} theme={theme} />
      {mark === undefined ? null : <Text style={styles.outdated}>{mark}</Text>}
      <ThreadLink id={link} thread={thread} theme={theme} />
    </>
  );
}

interface UnfoldedProps
  extends
    RepliesShownProps,
    MarksProps,
    Pick<ButtonsProps, "onReply" | "onResolve" | "onSend" | "sentTo"> {}

// All of the thread: the lines it was on, where the diff has others in their place, its comments, the
// replies pending to it, and what replies to it and resolves it.
function Unfolded({
  link,
  onReply,
  onResolve,
  onSend,
  sentTo,
  ...shown
}: UnfoldedProps): ReactElement {
  const {
    on: { thread },
    replies: { replying },
    theme,
  } = shown;

  return (
    <>
      <OriginalLines lines={shown.on.original} theme={theme} />
      <ThreadComments thread={thread} theme={theme}>
        <Marks on={shown.on} link={link} theme={theme} />
      </ThreadComments>
      <RepliesShown {...shown} />
      <Buttons
        thread={thread}
        canReply={thread.canReply && !isReplying(replying, thread.id, "line")}
        onReply={onReply}
        onResolve={onResolve}
        onSend={onSend}
        sentTo={sentTo}
        theme={theme}
      />
    </>
  );
}

// A thread of the pull request, under its line: with focus on it, keys reply to it, resolve it,
// send it to an agent, fold it, open it on GitHub, and move focus to the threads after it and
// before it, and back to its lines.
function ShownThread(props: ShownProps): ReactElement {
  const { on, onLines, threads, replies, theme } = props;
  const { thread, target } = on;
  const { canReply, canResolve, isResolved } = thread;
  const box = useRef<View>(null);
  const link = useId();
  const sentTo = useId();
  const { notes, onSend } = useContext(SendsThreadsContext);
  const { toListed } = useContext(KeyboardFocusContext);
  const list = useContext(ListShownContext);
  const folded = showsFolded(threads.folded, thread.id, replies.replying);

  function toThread(): void {
    box.current?.focus();
  }

  function toLines(): void {
    onLines?.(target);
  }

  function send(): void {
    toThread();
    onSend(thread);
  }

  function fold(folds: boolean): void {
    threads.onFold(thread.id, folds);
    toThread();
  }

  function reply(): void {
    replies.onReply(thread.id, "line");
  }

  function resolve(): void {
    threads.onResolve(thread);
    toThread();
  }

  return (
    <UnderLineBox
      shown={threadKey(thread)}
      label={threadLabel(thread)}
      describedBy={describedBy(notes, thread, sentTo)}
      box={box}
      visits={threads}
      place="thread"
      onCommand={(command, own) =>
        threadCommand(command, own, {
          canReply,
          canResolve,
          isResolved,
          isFolded: folded,
          onStep: threads.onStep,
          onLines: toLines,
          onRow: () => toListed(threadKey(thread)),
          onReply: reply,
          onResolve: resolve,
          onSend: send,
          onFold: fold,
          onGitHub: () => {
            followLink(link);
          },
        })
      }
      onGone={toLines}
      hints={() => hintsIn.thread({ canReply, canResolve, isResolved, folded, list }, onMac())}
      theme={theme}
    >
      <ThreadFold
        thread={thread}
        isFolded={folded}
        replies={replies.to(thread.id).length}
        onFold={fold}
        theme={theme}
      >
        <ThreadLink id={link} thread={thread} theme={theme} />
      </ThreadFold>
      {folded ? null : (
        <Unfolded
          link={link}
          onThread={() => {
            if (!startedInRow(replies.replying) || !toListed(threadKey(thread))) {
              toThread();
            }
          }}
          onReply={reply}
          onResolve={resolve}
          onSend={send}
          sentTo={sentTo}
          {...props}
        />
      )}
    </UnderLineBox>
  );
}

// A thread of the pull request, under its line, while it's read.
export function PullThreadCard(props: CardProps): ReactElement | null {
  const threads = useContext(PullThreadsContext);
  const replies = useContext(RepliesContext);

  return threads === undefined || replies === undefined ? null : (
    <ShownThread threads={threads} replies={replies} {...props} />
  );
}
