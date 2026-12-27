import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQueries } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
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

import type { LastReviewed } from "../shared/kept-review";
import type { ReviewChange } from "../shared/review";
import { keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import { agentServer } from "./agent-server";
import type { AgentNow } from "./comments";
import type { AgentServer, Destination } from "./feedback";
import { focusedRect, useFocusReturn } from "./focus-return";
import { agentsRead, agentsToRead, handedOf, KeptHandedContext } from "./handed";
import type { AgentsNow } from "./handed";
import { KeyHintsContext } from "./hint-store";
import type { Rect } from "./menu";
import { oneAfterAnother } from "./one-at-a-time";
import { PullReadContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import type { ReviewKeys } from "./review-keys";
import { cornerOf } from "./send-choice";
import { SendsThreadsContext } from "./send-context";
import type { SendsThreads } from "./send-context";
import { SendMenu } from "./send-menu";
import { isShown } from "./shown";
import {
  noteKey,
  reviewAfter,
  sendingAlso,
  sendingBut,
  sentAlone,
  startsAnew,
  threadsSaid,
  threadsTo,
  toSend,
} from "./thread-sending";
import type { ThreadsToSend } from "./thread-sending";
import { rectOf, useLatest } from "./web";
import { worktreeKeeper } from "./worktree-keeper";

// How many milliseconds apart an agent that has threads is read.
const readEvery = 10_000;

// An agent as read, as a query's data can't be undefined, nor told from none read where it's null.
interface ReadAgent {
  now: AgentNow | null;
}

// The agents, as last read: again every so often while the panel shows, but not one the host no
// longer has.
function useAgentsNow(
  server: AgentServer,
  toRead: ReturnType<typeof agentsToRead>,
  shows: boolean,
): AgentsNow {
  const combine = useCallback(
    (results: UseQueryResult<ReadAgent>[]) =>
      agentsRead(
        toRead,
        results.map(({ data }) => data?.now),
      ),
    [toRead],
  );

  return useQueries({
    queries: toRead.map(({ agent, sent }) => ({
      queryKey: ["better-diff agent sent threads", agent, sent],
      queryFn: async (): Promise<ReadAgent> => {
        const now = await server.readAgent(agent);

        return { now };
      },
      enabled: shows,
      refetchInterval: ({ state }: { state: { data: ReadAgent | undefined } }) =>
        state.data?.now === null ? (false as const) : readEvery,
    })),
    combine,
  });
}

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
  // What keys anywhere in the panel send threads with, and the panel's ID.
  keys: Pick<ReviewKeys, "addThreadSending">;
  panel: string;
  theme: PluginTheme;
  // What shows the threads.
  children: ReactNode;
}

const noneSent: ReadonlyMap<string, string> = new Map();

// What's known of the threads agents were sent, as the workspace keeps them, and by the agents, whose
// turns on them it keeps as ended once they are, with those being sent. And what sends threads, one
// sending after another, says what came of each, and has the workspace keep which went to whom.
function useHanded(
  server: AgentServer,
  { directory, threads: { listed }, reviewed, onChange }: ThreadSendingProps,
  shows: boolean,
) {
  const toast = useToast();
  const keepWorktree = useRpc(keepWorktreeRpc);
  const keepReviewed = useRpc(keepReviewedRpc);
  const { threads: kept, onChange: onHanded } = useContext(KeptHandedContext);
  const [sending, setSending] = useState(noneSent);
  const inTurn = useMemo(() => oneAfterAnother(), []);
  const toRead = useMemo(() => agentsToRead(listed, kept), [listed, kept]);
  const agents = useAgentsNow(server, toRead, shows);

  const handed = useMemo(
    () => handedOf({ listed, kept, agents, sending }),
    [listed, kept, agents, sending],
  );

  const { endings, isWith } = handed;

  useEffect(() => {
    if (endings.length > 0) {
      onHanded(...endings);
    }
  }, [onHanded, endings]);

  const latest = useLatest({
    toast,
    server: { ...server, ...worktreeKeeper(directory, { keepWorktree, keepReviewed }) },
    starts: startsAnew(reviewed, isWith),
    onChange,
    onHanded,
  });

  async function send(sent: ThreadsToSend, to: Destination, note: string): Promise<boolean> {
    const { starts } = latest.current;
    const told = await threadsTo(latest.current.server, sent, to, { note, starts });

    latest.current.toast.show(told.message, { variant: told.variant });
    latest.current.onChange(...reviewAfter(told));

    if (told.handed.length > 0) {
      latest.current.onHanded({ kind: "handed", threads: told.handed });
    }

    setSending((before) => sendingBut(before, sent));

    // So that the next one sent sees what this one changed.
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 0);
    });

    return told.handed.length > 0;
  }

  return {
    ...handed,
    sending,
    // Calls `onSent` once they are.
    onSend: (sent: ThreadsToSend, to: Destination, note: string, onSent: () => void) => {
      setSending((before) => sendingAlso(before, sent, to));
      void inTurn.run(async () => {
        if (await send(sent, to, note)) {
          onSent();
        }
      });
    },
  };
}

// Threads that an agent's to be chosen for: since when, in milliseconds since 1970, where on the page
// what they're sent from is.
interface Asked {
  sent: ThreadsToSend;
  at: number;
  of: Rect;
}

// What asks which agent to send threads to, and what's asked, with the note to it, which stays as
// it's written until those threads are sent, though the menu's closed.
function useAsking(sending: ReadonlyMap<string, string>, panel: string) {
  const [asked, setAsked] = useState<Asked>();
  const written = useRef(new Map<string, string>());
  const [note, setNote] = useState("");
  const latest = useLatest({ pull: useContext(PullReadContext), sending });
  const { keep } = useFocusReturn(asked !== undefined, panel);

  const onAsk = useCallback(
    (threads: readonly ListedThread[], of: Rect): boolean => {
      const sent = toSend(latest.current.pull, threads, latest.current.sending);

      if (sent !== undefined) {
        keep();
        setNote(written.current.get(noteKey(sent)) ?? "");
        setAsked({ sent, at: Date.now(), of });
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
// from then on is what's changed since the last review, unless an agent still has threads sent
// before.
export function ThreadSending(props: ThreadSendingProps): ReactElement {
  const { workspace, threads, keys, panel, theme, children } = props;
  const { listed } = threads;
  const paseo = usePaseo();
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);
  const [shows, setShows] = useState(false);
  const { notes, all, sending, onSend } = useHanded(server, props, shows);
  const { asked, note, onAsk, onNote, onSent, onClose } = useAsking(sending, panel);
  const hints = useContext(KeyHintsContext);
  const hasUnresolved = all.threads.length > 0;

  const sends = useMemo<SendsThreads>(() => {
    function besideFocus(): Rect {
      return focusedRect() ?? cornerOf(rectOf(panel));
    }

    return {
      notes,
      all,
      onSend: (thread) => {
        onAsk(sentAlone({ listed }, thread), besideFocus());
      },
      onSendAll: () => {
        onAsk(all.threads, besideFocus());
      },
    };
  }, [notes, all, listed, onAsk, panel]);

  useLayoutEffect(
    () => keys.addThreadSending(() => onAsk(all.threads, cornerOf(rectOf(panel)))),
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
            onSend(asked.sent, to, note, () => {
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
