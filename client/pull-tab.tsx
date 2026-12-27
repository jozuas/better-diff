import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Text, View } from "react-native";

import type { PullRequest } from "../shared/pull-request";
import type { PullReview } from "../shared/pull-threads";
import { heldOf } from "./held-threads";
import { restingView, useKeyUp, useListener, useSelecting } from "./keyboard";
import { apartNotice, PullApartContext, UnfetchedContext } from "./pull-apart";
import { PullReadContext, PullThreadsContext } from "./pull-context";
import type { PullRead, PullThreads } from "./pull-context";
import type { PullFocus } from "./pull-focus";
import { pullMoving } from "./pull-moving";
import type { PullMoving } from "./pull-moving";
import { BehindNotice, PullNotice, SinceNotice } from "./pull-notice";
import type { Folding } from "./pull-reviews";
import { failureSaid, isReading, noticeButtons, pullTitle, readingSaid } from "./pull-said";
import type { FailureSaid } from "./pull-said";
import { PullSections } from "./pull-sections";
import type { Collapsing } from "./pull-sections";
import { usePullStyles } from "./pull-styles";
import { PullTitle } from "./pull-title";
import type { Questions } from "./questions";
import { RepliesContext } from "./replying";
import type { Replies } from "./replying";
import { reviewersOf } from "./reviewers";
import { SendsThreadsContext } from "./send-context";
import { SinceYoursContext } from "./since-review";
import { ThreadFocusContext } from "./thread-focus";
import { newsOf, newsShown } from "./thread-news";
import { pullPlaces, reachedAt, straysOf, threadsBySection } from "./thread-sections";
import type { HeldThread, PullListed, PullPlace } from "./thread-sections";
import { useLatest } from "./web";
import { turnsOf } from "./whose-turn";
import type { Turns } from "./whose-turn";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const CSS: { escape: (identifier: string) => string };

interface PullTabProps extends Collapsing, Folding {
  pullRequest: PullRequest;
  // Where keys move focus in it, which outlives it.
  focus: PullFocus;
  // Shows all of the pull request beside the sidebar.
  onOverview: () => void;
  questions: Questions;
  theme: PluginTheme;
}

interface ShownProps extends PullTabProps {
  pull: PullRead;
  threads: PullThreads;
  replies: Replies;
}

// Whether what the element with the id lists is to stay where it is, so that a press lands on what it was
// aimed at: with focus in it, while the pointer's over it, or pressed since it was.
function useStaying(id: string): boolean {
  const [isIn, setIsIn] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [isPressed, setIsPressed] = useState(false);

  useListener(id, "focusin", () => {
    setIsIn(true);
  });
  useListener(id, "focusout", ({ relatedTarget }) => {
    // Focus that's gone to nothing, as with the field it was in, hasn't gone elsewhere yet.
    if (relatedTarget !== null) {
      setIsIn(relatedTarget.closest?.(`#${CSS.escape(id)}`) !== null);
    }
  });
  useListener(id, "pointerenter", () => {
    setIsOver(true);
  });
  useListener(id, "pointerleave", () => {
    setIsOver(false);
  });
  useSelecting(
    id,
    () => {
      setIsPressed(true);
    },
    () => {
      setIsPressed(false);
    },
  );

  return isIn && (isOver || isPressed);
}

// The thread that has focus, and those that had it since the tab with the id is to keep what it lists
// where it is, each in the section it was in as focus came to it, so that they're listed there until then,
// given those there's something new in.
function useHeld(
  tab: string,
  { listed }: PullThreads,
  news: ReadonlySet<string>,
  turns: Turns | undefined,
): readonly HeldThread[] {
  const { subscribe, state } = useContext(ThreadFocusContext);
  const focused = useSyncExternalStore(subscribe, state);
  const stays = useStaying(tab);
  const [held, setHeld] = useState<readonly HeldThread[]>([]);
  const now = heldOf(held, { focused, stays }, listed, news, turns);

  if (now !== held) {
    setHeld(now);
  }

  return now;
}

// What the tab with the id lists, and the reviews among it, and which threads there's something new in, by
// their IDs.
function useListed(
  tab: string,
  shown: ShownProps,
  failure: FailureSaid | undefined,
): { reviews: PullReview[]; news: ReadonlySet<string>; listed: PullListed } {
  const { pull, threads, replies } = shown;
  const { read } = pull;
  const { listed } = threads;
  const { pending } = replies;
  const { notes, answered, seen } = useContext(SendsThreadsContext);

  const turns = useMemo(
    () => read && turnsOf(read, { notes, answered, seen }),
    [read, notes, answered, seen],
  );

  const news = useMemo(() => newsOf(read, seen, answered), [read, seen, answered]);
  const held = useHeld(tab, threads, news, turns);
  const hasSince = useContext(SinceYoursContext) !== undefined;
  const apart = useContext(PullApartContext);
  const hasCommand = apartNotice(apart, useContext(UnfetchedContext))?.command !== undefined;

  return useMemo(() => {
    const reviews = reviewersOf(read?.reviews ?? []);

    return {
      reviews,
      news: newsShown(read, seen, answered, held),
      listed: {
        notice: noticeButtons(failure, { hasCommand, hasSince }),
        reviews: reviews.map(({ id }) => id),
        sections: threadsBySection(listed, turns, held),
        strays: straysOf(listed, pending),
      },
    };
  }, [failure, hasCommand, hasSince, read, listed, pending, seen, answered, turns, held]);
}

// What moves focus through the tab, showing each thread it reaches in its diff, once keys stop, or
// once the key's let go in the element with the id.
function useMoving(id: string, { focus, threads, replies }: ShownProps): PullMoving {
  const latest = useLatest({ threads, replies });

  const moving = useMemo(
    () =>
      pullMoving(focus, (place) => {
        const now = latest.current;
        const reached = reachedAt(place, now.threads.listed, now.replies.pending);

        if (reached !== undefined) {
          now.threads.onReach(reached.listed, reached.reply);
        }
      }),
    [focus, latest],
  );

  useKeyUp(id, moving.flush);
  useEffect(() => moving.dispose, [moving]);

  return moving;
}

interface ContentsProps extends ShownProps {
  // What keeps the pull request from being read, if anything does.
  wrong: FailureSaid | undefined;
  reviews: readonly PullReview[];
  news: ReadonlySet<string>;
  listed: PullListed;
  order: readonly PullPlace[];
  moving: PullMoving;
}

// What there is to say of the pull request: why it couldn't be read, if it couldn't, and which of its
// commits aren't here, if any, or else what's changed since the viewer's review of it, if anything, over what was read of it, if anything was.
function Contents({ pull, wrong, ...props }: ContentsProps): ReactElement {
  const { read, asOf, onRefresh } = pull;

  return (
    <>
      {wrong === undefined ? null : (
        <PullNotice
          failure={wrong}
          asOf={asOf}
          onRetry={onRefresh}
          moving={props.moving}
          theme={props.theme}
        />
      )}
      <BehindNotice moving={props.moving} theme={props.theme} />
      <SinceNotice moving={props.moving} theme={props.theme} />
      {read === undefined ? null : <PullSections {...props} read={read} />}
    </>
  );
}

function Shown(props: ShownProps): ReactElement {
  const { focus, onOverview, collapsed, pullRequest, pull, replies, theme } = props;
  const { read, failure, onOpened } = pull;
  const styles = usePullStyles(theme);
  const id = useId();
  const moving = useMoving(id, props);

  const wrong = useMemo(
    () => (failure === undefined ? undefined : failureSaid(pullRequest, failure)),
    [pullRequest, failure],
  );

  const { reviews, news, listed } = useListed(id, props, wrong);
  const order = useMemo(() => pullPlaces(listed, collapsed, replies), [listed, collapsed, replies]);

  useLayoutEffect(() => {
    focus.lists({ shown: order, all: pullPlaces(listed, [], replies) });
  }, [focus, order, listed, replies]);

  useEffect(() => {
    void onOpened();
  }, [onOpened]);

  return (
    <View nativeID={id} role="group" accessibilityLabel={pullTitle(pullRequest)} style={styles.tab}>
      <PullTitle
        pullRequest={pullRequest}
        read={read}
        onOverview={onOverview}
        moving={moving}
        theme={theme}
      />
      <ScrollView style={styles.list} contentContainerStyle={styles.listed} {...restingView}>
        {isReading(pull) ? <Text style={styles.instead}>{readingSaid(pullRequest)}</Text> : null}
        <Contents
          {...props}
          wrong={wrong}
          reviews={reviews}
          news={news}
          listed={listed}
          order={order}
          moving={moving}
        />
      </ScrollView>
    </View>
  );
}

// The branch's pull request, in the sidebar: what it's called, its reviews, and its threads, by whose
// turn each is, or what keeps it from being read, and what to do about it. It's read again as this
// shows.
export function PullTab(props: PullTabProps): ReactElement | null {
  const pull = useContext(PullReadContext);
  const threads = useContext(PullThreadsContext);
  const replies = useContext(RepliesContext);

  return threads === undefined || replies === undefined ? null : (
    <Shown {...props} pull={pull} threads={threads} replies={replies} />
  );
}
