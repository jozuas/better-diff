import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQueries } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { View } from "react-native";

import type { LastReviewed } from "../shared/last-reviewed";
import type { ReviewChange, SeenThread } from "../shared/review";
import { fileVersionsRpc, keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import { agentServer } from "./agent-server";
import { agentsNowQueries } from "./agents-now";
import type { ReviewComment } from "./comments";
import type { AgentServer, Destination, Handing } from "./feedback";
import { focusedRect, useFocusReturn } from "./focus-return";
import { agentsToRead, handedOf, KeptHandedContext } from "./handed";
import { handedAgain } from "./handing";
import { KeyHintsContext } from "./hint-store";
import type { Rect } from "./menu";
import { oneAfterAnother } from "./one-at-a-time";
import { OpenAgentContext } from "./open-agent";
import { agentTold, toastOptions } from "./posting-told";
import { PullReadContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import { KeptRepliesContext, repliesKept } from "./replying";
import type { ReviewKeys } from "./review-keys";
import { cornerOf } from "./send-choice";
import { SendsThreadsContext } from "./send-context";
import type { SendsThreads } from "./send-context";
import { SendMenu } from "./send-menu";
import { isShown } from "./shown";
import { SinceReadContext } from "./since-review";
import type { ThreadsToSend } from "./thread-prompt";
import {
  noteKey,
  reviewAfter,
  sendingAlso,
  sendingBut,
  sentAlone,
  startsAnew,
  startsWith,
  goesOnSaid,
  knowingOf,
  threadsSaid,
  threadsTo,
  toSend,
} from "./thread-sending";
import type { Knowing } from "./thread-sending";
import { failedBut, failedToSend, unsentOf } from "./unsent";
import type { Failed } from "./unsent";
import { rectOf, useLatest } from "./web";
import { worktreeKeeper } from "./worktree-keeper";

export interface ThreadSendingProps {
  // The worktree's, and its workspace's ID, whose agents threads, and comments, are sent to.
  directory: string;
  workspace: string;
  // The pull request's threads, where they are here.
  threads: Pick<PullThreads, "listed">;
  // The worktree as the last review was sent of it, or that there's none, once it's known, and what
  // changes the review.
  reviewed: LastReviewed | undefined;
  onChange: (...changes: ReviewChange[]) => void;
  // The resolved threads the viewer's been on, or has resolved here, as they were then.
  seen: readonly SeenThread[];
  // What keys anywhere in the panel send threads with, and the panel's ID.
  keys: Pick<ReviewKeys, "addThreadSending">;
  panel: string;
  theme: PluginTheme;
  // What shows the threads.
  children: ReactNode;
}

interface SendingThreadsProps extends ThreadSendingProps {
  // The thread a reply's being written to, by its ID, if one is.
  replying: string | undefined;
}

const noneSent: ReadonlyMap<string, string> = new Map();

// Threads to send, and whether that's from what sends all of them together, rather than from the one.
interface ToSend {
  sent: ThreadsToSend;
  isOfAll: boolean;
}

// What's known of the threads agents were sent, as the workspace keeps them, and by the agents, whose
// turns on them it keeps as ended once they are, with those being sent. And what sends threads, one
// sending after another, says what came of each, and has the workspace keep which went to whom.
function useHanded(
  server: AgentServer,
  { directory, threads: { listed }, replying, reviewed, onChange }: SendingThreadsProps,
  shows: boolean,
) {
  const toast = useToast();
  const keepWorktree = useRpc(keepWorktreeRpc);
  const keepReviewed = useRpc(keepReviewedRpc);
  const readVersions = useRpc(fileVersionsRpc);
  const { threads: kept, onChange: onHanded } = useContext(KeptHandedContext);
  const { read: reader } = useContext(PullReadContext);
  const replies = repliesKept(useContext(KeptRepliesContext));
  const viewer = reader?.viewer;
  const [sending, setSending] = useState(noneSent);
  const [failed, setFailed] = useState<readonly Failed[]>([]);
  const inTurn = useMemo(() => oneAfterAnother(), []);
  const toRead = useMemo(() => agentsToRead(listed, kept), [listed, kept]);

  const agents = useQueries(
    useMemo(() => agentsNowQueries(server, toRead, shows), [server, toRead, shows]),
  );

  const handed = useMemo(
    () => handedOf({ listed, kept, agents, sending, replies, replying, reader }),
    [listed, kept, agents, sending, replies, replying, reader],
  );

  const { endings, isWith, answered } = handed;
  const unsent = useMemo(() => unsentOf(failed, listed, answered), [failed, listed, answered]);
  const starts = startsAnew(reviewed, { isWith, isOwn: reader?.isOwn });

  useEffect(() => {
    if (endings.length > 0) {
      onHanded(...endings);
    }
  }, [onHanded, endings]);

  const latest = useLatest({
    toast,
    server: {
      ...server,
      ...worktreeKeeper(directory, { keepWorktree, keepReviewed, readVersions }),
    },
    starts,
    onChange,
    onHanded,
    listed,
    sentBefore: { kept, viewer },
    since: useContext(SinceReadContext),
  });

  async function send({ sent, isOfAll }: ToSend, to: Destination, note: string): Promise<boolean> {
    const { server: now, starts: isAnew, sentBefore, since } = latest.current;

    const told = await threadsTo(now, sent, to, {
      note,
      starts: startsWith(isAnew, { isAlone: !isOfAll, since }),
      before: sentBefore,
    });

    const isSent = told.handed.length > 0;

    latest.current.toast.show(told.message, toastOptions(agentTold(told)));
    latest.current.onChange(...reviewAfter(told));

    if (isSent) {
      latest.current.onHanded({ kind: "handed", threads: told.handed });
    } else {
      const unsentNow = failedToSend(sent, { said: told.message, at: Date.now(), isOfAll });

      setFailed((before) => [...before, unsentNow]);
    }

    setSending((before) => sendingBut(before, sent));

    // So that the next one sent sees what this one changed.
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 0);
    });

    return isSent;
  }

  return {
    ...handed,
    unsent,
    starts,
    sending,
    replies,
    onReviewed: useCallback(
      (comments: readonly ReviewComment[], handing: Handing) => {
        const { listed: now, sentBefore } = latest.current;
        const again = handedAgain(now, comments, handing, sentBefore);

        if (again.length > 0) {
          latest.current.onHanded({ kind: "handed", threads: again });
        }
      },
      [latest],
    ),
    // Calls `onSent` once they are.
    onSend: (asked: ToSend, to: Destination, note: string, onSent: () => void) => {
      setSending((before) => sendingAlso(before, asked.sent, to));
      setFailed((before) => failedBut(before, asked.sent));
      void inTurn.run(async () => {
        if (await send(asked, to, note)) {
          onSent();
        }
      });
    },
  };
}

// Threads that an agent's to be chosen for: since when, in milliseconds since 1970, where on the page
// what they're sent from is.
interface Asked extends ToSend {
  at: number;
  of: Rect;
  // The agent that knew them then, if there was one.
  knowing: Knowing | undefined;
}

// What asks which agent to send threads to, and what's asked, with the note to it, which stays as
// it's written until those threads are sent, though the menu's closed.
function useAsking(
  { sending, replies, notes }: Pick<ReturnType<typeof useHanded>, "sending" | "replies" | "notes">,
  panel: string,
) {
  const [asked, setAsked] = useState<Asked>();
  const written = useRef(new Map<string, string>());
  const [note, setNote] = useState("");
  const latest = useLatest({ pull: useContext(PullReadContext), sending, replies, notes });
  const { keep } = useFocusReturn(asked !== undefined, panel);

  const onAsk = useCallback(
    (threads: readonly ListedThread[], of: Rect, isOfAll: boolean): boolean => {
      const sent = toSend(latest.current.pull, threads, latest.current);

      if (sent !== undefined) {
        const knowing = knowingOf(sent, latest.current.notes);

        keep();
        setNote(written.current.get(noteKey(sent)) ?? "");
        setAsked({ sent, isOfAll, at: Date.now(), of, knowing });
      }

      return sent !== undefined;
    },
    [latest, keep],
  );

  return {
    asked,
    note,
    onAsk,
    onNote: (sent: ThreadsToSend, text: string) => {
      written.current.set(noteKey(sent), text);
      setNote(text);
    },
    onSent: (sent: ThreadsToSend) => {
      written.current.delete(noteKey(sent));
    },
    onClose: () => {
      setAsked(undefined);
    },
  };
}

// Has what's in it send threads of the branch's pull request to an agent of the workspace, chosen
// from a menu, and say which agent each is with. The comments pending stay so, but what changes
// from then on is what's changed since the last review, unless the pull request's someone else's, or an
// agent still has threads sent before.
export function ThreadSending(props: SendingThreadsProps): ReactElement {
  const { workspace, threads, seen, keys, panel, theme, children } = props;
  const { listed } = threads;
  const paseo = usePaseo();
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);
  const [shows, setShows] = useState(false);
  const handed = useHanded(server, props, shows);
  const { notes, unsent, answered, all, starts, onReviewed, onSend } = handed;
  const { asked, note, onAsk, onNote, onSent, onClose } = useAsking(handed, panel);
  const hints = useContext(KeyHintsContext);
  const openAgent = useContext(OpenAgentContext);
  const hasUnresolved = all.threads.length > 0;

  const sends = useMemo<SendsThreads>(() => {
    function besideFocus(): Rect {
      return focusedRect() ?? cornerOf(rectOf(panel));
    }

    return {
      notes,
      unsent,
      answered,
      seen,
      all,
      onSend: (thread) => {
        onAsk(sentAlone({ listed }, thread), besideFocus(), false);
      },
      onSendAll: () => {
        onAsk(all.threads, besideFocus(), true);
      },
      startsAnew: starts,
      onReviewed,
      openAgent,
    };
  }, [notes, unsent, answered, seen, all, starts, onReviewed, openAgent, listed, onAsk, panel]);

  useLayoutEffect(
    () => keys.addThreadSending(() => onAsk(all.threads, cornerOf(rectOf(panel)), true)),
    [keys, onAsk, all, panel],
  );
  useLayoutEffect(() => {
    hints.having({ unresolved: hasUnresolved });
  }, [hints, hasUnresolved]);

  return (
    <SendsThreadsContext value={sends}>
      <View
        style={{ flex: 1, flexDirection: "row" }}
        onLayout={({ nativeEvent: { layout } }) => {
          setShows(isShown(layout));
        }}
      >
        {children}
      </View>
      {asked === undefined ? null : (
        <SendMenu
          what={threadsSaid(asked.sent)}
          goesOn={goesOnSaid(asked.sent, notes)}
          knowing={asked.knowing}
          of={asked.of}
          at={asked.at}
          server={server}
          workspace={workspace}
          note={note}
          onNote={(text) => {
            onNote(asked.sent, text);
          }}
          onSend={(to) => {
            onClose();
            onSend(asked, to, note, () => {
              onSent(asked.sent);
            });
          }}
          onClose={onClose}
          theme={theme}
        />
      )}
    </SendsThreadsContext>
  );
}
