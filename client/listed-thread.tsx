import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { memo, useContext, useId, useMemo, useSyncExternalStore } from "react";
import { View } from "react-native";

import { Description } from "./announcements";
import type { CommentKey } from "./focus-into";
import { foldsOf } from "./folds";
import { followLink } from "./follow-link";
import { IconButton } from "./icon-button";
import { chordOf } from "./keymap";
import type { ListPlace } from "./list-focus";
import { ListedReply } from "./listed-reply";
import { placeMark } from "./marked";
import { PendingReplies } from "./pending-replies";
import { repliesPending } from "./pending-said";
import { PullApartContext, isBehind } from "./pull-apart";
import type { PullThreads } from "./pull-context";
import { pullHintsIn } from "./pull-hints";
import type { PullMoving } from "./pull-moving";
import type { Folding } from "./pull-reviews";
import { PullRow } from "./pull-row";
import { usePullStyles } from "./pull-styles";
import { placeOf, threadKey } from "./pull-threads";
import type { Questions } from "./questions";
import { replyKey } from "./replying";
import type { Replies } from "./replying";
import { SendListedThread } from "./send-buttons";
import { SendsThreadsContext } from "./send-context";
import { nameTip, shortcutText } from "./shortcuts";
import { ThreadFocusContext } from "./thread-focus";
import { threadItemCommand } from "./thread-keys";
import { ThreadLink } from "./thread-link";
import { rowLabel, unfoldedIn } from "./thread-listing";
import { resolveIcon, resolveLabel, threadLabel } from "./thread-said";
import { Marks, ThreadStart, Where, WholeThread } from "./thread-start";
import type { ThreadProps } from "./thread-start";
import { describedBy } from "./unsent";
import { onMac } from "./web";
import { WithFolds } from "./with-folds";
import type { FoldedTexts } from "./with-folds";

// What lists the pull request's threads in its tab.
export interface ListingProps {
  threads: Pick<PullThreads, "onShow" | "onReach" | "onResolve">;
  replies: Replies;
  questions: Questions;
  moving: PullMoving;
  theme: PluginTheme;
}

interface ThreadButtonsProps extends Pick<ThreadProps, "listed" | "theme"> {
  // The ID of what the link to the thread is in.
  link: string;
  onReply: () => void;
  onResolve: () => void;
  onSend: () => void;
}

// What replies to a thread, and what resolves it, or unresolves it, where GitHub lets the viewer,
// what sends it to an agent, and a link to it there.
function ThreadButtons({
  listed: { thread },
  link,
  onReply,
  onResolve,
  onSend,
  theme,
}: ThreadButtonsProps): ReactElement {
  return (
    <>
      {thread.canReply ? (
        <IconButton
          label="Reply to thread"
          icon="Reply"
          shortcut={nameTip(
            "Reply",
            shortcutText(chordOf("threadItem", "reply", onMac()), onMac()),
          )}
          onPress={onReply}
          theme={theme}
        />
      ) : null}
      {thread.canResolve ? (
        <IconButton
          label={`${resolveLabel(thread)} thread`}
          icon={resolveIcon(thread)}
          shortcut={nameTip(
            resolveLabel(thread),
            shortcutText(chordOf("threadItem", "resolve", onMac()), onMac()),
          )}
          onPress={onResolve}
          theme={theme}
        />
      ) : null}
      <SendListedThread onSend={onSend} theme={theme} />
      <ThreadLink id={link} thread={thread} bare theme={theme} />
    </>
  );
}

interface ListedThreadProps extends ThreadProps, ListingProps {
  // Whether all of it shows in its row, where no diff shows it.
  isUnfolded: boolean;
  onFold: Folding["onFold"];
  // The places keys move focus through, among them the replies pending to it.
  order: readonly ListPlace[];
}

interface RepliesPendingProps extends Omit<ListingProps, "threads"> {
  // The thread's, by its ID, and what moves focus to that.
  thread: string;
  onThread: () => void;
  // Shows the reply in the thread's diff, where one can.
  onShowReply: ((reply: CommentKey) => void) | undefined;
  order: readonly ListPlace[];
}

// The replies pending to a thread, under its row, or with none, as it's gone, and one being written
// there.
export function RepliesPending({
  thread,
  onThread,
  onShowReply,
  order,
  ...listing
}: RepliesPendingProps): ReactElement {
  const { replies, moving, theme } = listing;
  const styles = usePullStyles(theme);

  function showing(reply: CommentKey): (() => void) | undefined {
    return onShowReply === undefined
      ? undefined
      : () => {
          onShowReply(reply);
        };
  }

  return (
    <View style={styles.replies}>
      <PendingReplies
        thread={thread}
        where="list"
        replies={replies}
        focus={moving.focus}
        onThread={onThread}
        theme={theme}
      >
        {(reply) => (
          <ListedReply
            key={reply.id}
            reply={reply}
            onShowReply={showing(replyKey(reply.id))}
            onGone={onThread}
            order={order}
            {...listing}
          />
        )}
      </PendingReplies>
    </View>
  );
}

// Those under a thread's row, which can show in its diff, where one shows it.
function ThreadReplies({
  listed,
  onShow,
  ...pending
}: Omit<RepliesPendingProps, "onShowReply" | "thread"> &
  Pick<ThreadProps, "listed"> &
  Pick<PullThreads, "onShow">): ReactElement {
  return (
    <RepliesPending
      thread={listed.thread.id}
      onShowReply={
        listed.file === undefined
          ? undefined
          : (reply) => {
              onShow(listed, reply);
            }
      }
      {...pending}
    />
  );
}

interface ThreadRowProps extends ListedThreadProps {
  // What its comments have folded.
  folding: FoldedTexts;
}

// A thread the pull request's tab lists: where it is, how it starts, and the last answer to it, and under
// it, the replies pending to it. Pressed, it shows in its diff, or where none shows it, unfolds. With
// focus on it, keys reply to it there, resolve it, which leaves it where it's listed until focus leaves
// it, send it to an agent, open it on GitHub, move focus into it in its diff, or unfold it, and move
// focus on through the tab.
function ThreadRow({
  listed,
  section,
  viewer,
  isNew,
  isUnfolded,
  onFold,
  threads,
  order,
  folding,
  ...listing
}: ThreadRowProps): ReactElement {
  const { replies, moving, theme } = listing;
  const { thread, file } = listed;
  const { canReply, canResolve } = thread;
  const link = useId();
  const place = threadKey(thread);
  const focused = useContext(ThreadFocusContext);
  const current = useSyncExternalStore(focused.subscribe, () => focused.state() === thread.id);
  const sentTo = useId();
  const pending = useId();
  const sends = useContext(SendsThreadsContext);
  const apart = useContext(PullApartContext);
  const unfolded = unfoldedIn(listed, isUnfolded);

  function reply(): void {
    if (file === undefined) {
      onFold(place, false);
      replies.onReply(thread.id, "list");
    } else {
      threads.onReach(listed);
      replies.onReply(thread.id, "line", true);
    }
  }

  function resolve(): void {
    threads.onResolve(thread);
    moving.focus.to(place);
  }

  function send(): void {
    moving.focus.to(place);
    sends.onSend(thread);
  }

  return (
    <PullRow
      label={threadLabel(thread)}
      says={rowLabel(listed, section, { viewer, isNew, isBehind: isBehind(apart) })}
      place={place}
      keys="threadItem"
      onCommand={(command, own) =>
        threadItemCommand(command, own, {
          ...moving.movesFrom(place),
          canReply,
          canResolve,
          onReply: reply,
          onResolve: resolve,
          onSend: send,
          onGitHub: () => {
            followLink(link);
          },
          onShow: () => {
            if (unfolded === undefined) {
              threads.onShow(listed);
            } else {
              onFold(place, false);
            }
          },
          onFold: () => {
            onFold(place, true);
          },
          isUnfolded: unfolded === true,
          onUnfoldAll: folding.onUnfold,
          onFoldBack: folding.onFoldBack,
        })
      }
      hints={() =>
        pullHintsIn.thread({ ...thread, ...folding, unfolded, ...moving.leadsFrom(place) }, onMac())
      }
      focus={moving.focus}
      current={current}
      unfolded={unfolded}
      onPress={() => {
        if (unfolded === undefined) {
          threads.onReach(listed);
        } else {
          onFold(place, unfolded);
        }
      }}
      marks={placeMark(placeOf(listed), place)}
      describedBy={[describedBy(sends, thread, sentTo), pending].join(" ")}
      buttons={
        <ThreadButtons
          listed={listed}
          link={link}
          onReply={reply}
          onResolve={resolve}
          onSend={send}
          theme={theme}
        />
      }
      under={
        <>
          <Description id={pending}>{repliesPending(replies.to(thread.id).length)}</Description>
          {unfolded === true ? <WholeThread listed={listed} sentTo={sentTo} theme={theme} /> : null}
          <ThreadReplies
            listed={listed}
            onShow={threads.onShow}
            onThread={() => {
              moving.focus.toNearest(place);
            }}
            order={order}
            {...listing}
          />
        </>
      }
      theme={theme}
    >
      <Where listed={listed} theme={theme} />
      <Marks listed={listed} section={section} viewer={viewer} theme={theme} />
      {unfolded === true ? null : (
        <ThreadStart listed={listed} isNew={isNew} sentTo={sentTo} theme={theme} />
      )}
    </PullRow>
  );
}

// The thread, with what its comments have folded, while all of it shows in its row.
function ThreadWithFolds(props: ListedThreadProps): ReactElement {
  const { listed, isUnfolded } = props;
  const { thread } = listed;
  const all = useMemo(() => (isUnfolded ? foldsOf(thread) : []), [isUnfolded, thread]);

  return <WithFolds all={all}>{(folding) => <ThreadRow {...props} folding={folding} />}</WithFolds>;
}

// Rendered again only once what it's rendered with changes, as there can be hundreds of threads.
export const ListedThreadItem = memo(ThreadWithFolds);
