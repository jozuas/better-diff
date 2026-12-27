import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { memo, useContext, useId, useSyncExternalStore } from "react";
import { View } from "react-native";

import type { CommentKey } from "./focus-into";
import { followLink } from "./follow-link";
import { describedBy } from "./handed";
import { IconButton } from "./icon-button";
import { chordOf } from "./keymap";
import type { ListPlace } from "./list-focus";
import { ListedReply } from "./listed-reply";
import { placeMark } from "./marked";
import { PendingReplies } from "./pending-replies";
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
import { shortcutText } from "./shortcuts";
import { ThreadFocusContext } from "./thread-focus";
import { threadItemCommand } from "./thread-keys";
import { ThreadLink } from "./thread-link";
import { rowLabel, unfoldedIn } from "./thread-listing";
import { resolveIcon, resolveLabel, threadLabel } from "./thread-said";
import { ThreadStart, Where, WholeThread } from "./thread-start";
import type { ThreadProps } from "./thread-start";
import { onMac } from "./web";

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
          shortcut={shortcutText(chordOf("threadItem", "reply", onMac()), onMac())}
          onPress={onReply}
          theme={theme}
        />
      ) : null}
      {thread.canResolve ? (
        <IconButton
          label={`${resolveLabel(thread)} thread`}
          icon={resolveIcon(thread)}
          shortcut={shortcutText(chordOf("threadItem", "resolve", onMac()), onMac())}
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

// The replies pending to a thread, under its row, and one being written there.
function RepliesPending({
  listed,
  threads,
  replies,
  questions,
  moving,
  order,
  theme,
}: ListedThreadProps): ReactElement {
  const styles = usePullStyles(theme);
  const { thread, file } = listed;

  // Shows the reply in the thread's diff, where one can.
  function showing(reply: CommentKey): (() => void) | undefined {
    return file === undefined
      ? undefined
      : () => {
          threads.onShow(listed, reply);
        };
  }

  return (
    <View style={styles.replies}>
      <PendingReplies
        thread={thread.id}
        where="list"
        replies={replies}
        focus={moving.focus}
        onThread={() => {
          moving.focus.to(threadKey(thread));
        }}
        theme={theme}
      >
        {(reply) => (
          <ListedReply
            key={reply.id}
            reply={reply}
            onShowReply={showing(replyKey(reply.id))}
            order={order}
            replies={replies}
            questions={questions}
            moving={moving}
            theme={theme}
          />
        )}
      </PendingReplies>
    </View>
  );
}

// A thread the pull request's tab lists: where it is, how it starts, and the last answer to it, and under
// it, the replies pending to it. Pressed, it shows in its diff, or where none shows it, unfolds. With
// focus on it, keys reply to it there, resolve it, which leaves it where it's listed until focus leaves
// it, send it to an agent, open it on GitHub, move focus into it in its diff, or unfold it, and move
// focus on through the tab.
function ThreadRow(props: ListedThreadProps): ReactElement {
  const { listed, section, isNew, onFold, threads, replies, moving, theme } = props;
  const { thread, file } = listed;
  const { canReply, canResolve, isResolved } = thread;
  const link = useId();
  const place = threadKey(thread);
  const focused = useContext(ThreadFocusContext);
  const current = useSyncExternalStore(focused.subscribe, () => focused.state() === thread.id);
  const sentTo = useId();
  const { notes, onSend } = useContext(SendsThreadsContext);
  const unfolded = unfoldedIn(listed, props.isUnfolded);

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
  }

  function send(): void {
    moving.focus.to(place);
    onSend(thread);
  }

  return (
    <PullRow
      label={threadLabel(thread)}
      says={rowLabel(listed, section, isNew)}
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
        })
      }
      hints={() => pullHintsIn.thread({ canReply, canResolve, isResolved, unfolded }, onMac())}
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
      describedBy={describedBy(notes, thread, sentTo)}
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
          {unfolded === true ? <WholeThread listed={listed} sentTo={sentTo} theme={theme} /> : null}
          <RepliesPending {...props} />
        </>
      }
      theme={theme}
    >
      <Where listed={listed} section={section} theme={theme} />
      {unfolded === true ? null : (
        <ThreadStart listed={listed} isNew={isNew} sentTo={sentTo} theme={theme} />
      )}
    </PullRow>
  );
}

// Rendered again only once what it's rendered with changes, as there can be hundreds of threads.
export const ListedThreadItem = memo(ThreadRow);
