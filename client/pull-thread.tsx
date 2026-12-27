import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useCallback, useContext, useId, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";

import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { deleteReply } from "./actions";
import { Description } from "./announcements";
import { useCommentStyles } from "./comment-styles";
import type { LineComments } from "./commenting";
import type { CommentTarget } from "./comments";
import { KeyboardFocusContext } from "./focus";
import { foldsOf } from "./folds";
import { followLink } from "./follow-link";
import { ListShownContext } from "./hint-store";
import { allOf, commentsShown, withOne } from "./long-threads";
import { OriginalLines } from "./original-lines";
import { PendingCard, RangeLabel } from "./pending-card";
import { PendingReplies } from "./pending-replies";
import { replyDescribed, threadDescribed } from "./pending-said";
import { PullApartContext, isBehind } from "./pull-apart";
import { PullThreadsContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { threadKey } from "./pull-threads";
import type { Quotes } from "./quoted-lines";
import { isReplying, RepliesContext, replyKey, showsFolded, startedInRow } from "./replying";
import type { Replies } from "./replying";
import type { Review } from "./review-context";
import { SendsThreadsContext } from "./send-context";
import { ThreadButtons } from "./thread-buttons";
import type { ThreadButtonsProps } from "./thread-buttons";
import { ThreadComments } from "./thread-comments";
import type { Unfolding } from "./thread-comments";
import { ThreadFold } from "./thread-fold";
import { threadHints } from "./thread-hints";
import { threadCommand } from "./thread-keys";
import { ThreadLink } from "./thread-link";
import { threadName } from "./thread-listing";
import { markOf } from "./thread-said";
import type { ThreadOnLines } from "./under-line";
import { UnderLineBox } from "./under-line-box";
import { pendingMark } from "./unfinished";
import { describedBy } from "./unsent";
import { onMac } from "./web";
import { WithFolds } from "./with-folds";
import type { FoldedTexts } from "./with-folds";

interface CardProps {
  on: ThreadOnLines;
  review: Review;
  // Moves focus back to the lines it's on.
  onLines: ((target: CommentTarget) => void) | undefined;
  linesOn: LineComments["linesOn"];
  // Which of the lines it was on, as they were, show with it.
  quotes: Quotes;
  theme: PluginTheme;
}

interface ShownProps extends CardProps {
  threads: PullThreads;
  replies: Replies;
  // What its comments have folded.
  folding: FoldedTexts;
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
  threads,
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
          mark={pendingMark(reply)}
          kind="reply"
          body={reply.body}
          described={replyDescribed(threads, thread.id, {
            body: reply.body,
            note: replies.noteOf(reply)?.said,
          })}
          note={replies.noteOf(reply)}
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

interface MarksProps extends Pick<ShownProps, "on" | "theme"> {
  // The ID of what the link to the thread is in.
  link: string;
}

// Which lines the thread's on, where they're several, how they've changed since, where they have, and a
// link to it on GitHub.
function Marks({ on: { thread, place, target }, link, theme }: MarksProps): ReactElement {
  const styles = useCommentStyles(theme);
  const mark = markOf(thread, place, isBehind(useContext(PullApartContext)));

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
    Pick<ThreadButtonsProps, "onReply" | "onResolve" | "onSend" | "sentTo"> {
  unfolding: Unfolding;
}

// All of the thread: the lines it was on, where the diff has others in their place, its comments, the
// replies pending to it, and what replies to it and resolves it.
function Unfolded({
  link,
  onReply,
  onResolve,
  onSend,
  sentTo,
  unfolding,
  ...shown
}: UnfoldedProps): ReactElement {
  const {
    on: { thread },
    replies: { replying },
    theme,
  } = shown;

  return (
    <>
      <OriginalLines lines={shown.quotes(shown.on.original ?? [])} theme={theme} />
      <ThreadComments thread={thread} unfolding={unfolding} theme={theme}>
        <Marks on={shown.on} link={link} theme={theme} />
      </ThreadComments>
      <RepliesShown {...shown} />
      <ThreadButtons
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

interface UnfoldingNow {
  unfolding: Unfolding;
  hasMore: boolean;
}

// What a long thread has unfolded, and whether it leaves anything out, or cuts it short.
function useUnfolding(thread: PullThread, { unfolded, onUnfold }: PullThreads): UnfoldingNow {
  const [cut, setCut] = useState<ReadonlySet<string>>(new Set());

  const onCut = useCallback((comment: string, isCut: boolean) => {
    setCut((now) => withOne(now, comment, isCut));
  }, []);

  return {
    unfolding: { unfolded, onUnfold, onCut },
    hasMore: cut.size > 0 || commentsShown(thread, unfolded).between.length > 0,
  };
}

// A thread of the pull request, under its line: with focus on it, keys reply to it, resolve it,
// send it to an agent, fold it, show all of it, open it on GitHub, and move focus to the threads after it and
// before it, and back to its lines.
function ShownThread(props: ShownProps): ReactElement {
  const { on, onLines, linesOn, threads, replies, folding, theme } = props;
  const { thread, target } = on;
  const { canReply, canResolve, isResolved } = thread;
  const box = useRef<View>(null);
  const link = useId();
  const sentTo = useId();
  const description = useId();
  const sends = useContext(SendsThreadsContext);
  const { toListed } = useContext(KeyboardFocusContext);
  const list = useContext(ListShownContext);
  const { unfolding, hasMore } = useUnfolding(thread, threads);
  const folded = showsFolded(threads.folded, thread.id, replies.replying);

  function toThread(): void {
    box.current?.focus();
  }

  function toLines(): void {
    onLines?.(target);
  }

  function send(): void {
    toThread();
    sends.onSend(thread);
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
      label={threadName(thread, threads.listed)}
      describedBy={[description, describedBy(sends, thread, sentTo)].join(" ")}
      box={box}
      visits={threads}
      on={linesOn?.(target)}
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
          onWhole: () => {
            threads.onUnfold(allOf(thread));
            folding.onUnfold();
          },
          onFoldBack: folding.onFoldBack,
          onGitHub: () => {
            followLink(link);
          },
        })
      }
      onGone={toLines}
      hints={(file) =>
        threadHints({ ...thread, ...folding, ...file, folded, hasMore, list }, onMac())
      }
      theme={theme}
    >
      <Description id={description}>
        {threadDescribed(thread, replies.to(thread.id).length)}
      </Description>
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
          unfolding={unfolding}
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
  const { thread } = props.on;
  const all = useMemo(() => foldsOf(thread), [thread]);

  return threads === undefined || replies === undefined ? null : (
    <WithFolds all={all}>
      {(folding) => (
        <ShownThread threads={threads} replies={replies} folding={folding} {...props} />
      )}
    </WithFolds>
  );
}
