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
import type { SeenThread } from "../shared/review";
import { restingView, useKeyUp } from "./keyboard";
import { PullReadContext, PullThreadsContext } from "./pull-context";
import type { PullRead, PullThreads } from "./pull-context";
import type { PullFocus } from "./pull-focus";
import { pullMoving } from "./pull-moving";
import type { PullMoving } from "./pull-moving";
import { BehindNotice, PullNotice } from "./pull-notice";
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
import { ThreadFocusContext } from "./thread-focus";
import { newsOf, newsShown } from "./thread-news";
import { heldOf, pullPlaces, reachedAt, straysOf, threadsBySection } from "./thread-sections";
import type { HeldThread, PullListed, PullPlace } from "./thread-sections";
import { useLatest } from "./web";
import { turnsOf } from "./whose-turn";
import type { Turns } from "./whose-turn";

interface PullTabProps extends Collapsing, Folding {
  pullRequest: PullRequest;
  // Where keys move focus in it, which outlives it.
  focus: PullFocus;
  // The resolved threads the viewer's been on.
  seen: readonly SeenThread[];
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

// The thread that has focus, in the section it was in as focus came to it, so that it's listed there
// until focus leaves it, given those there's something new in.
function useHeld(
  { listed }: PullThreads,
  news: ReadonlySet<string>,
  turns: Turns | undefined,
): HeldThread | undefined {
  const focused = useContext(ThreadFocusContext);
  const id = useSyncExternalStore(focused.subscribe, focused.state);
  const [held, setHeld] = useState<HeldThread>();
  const now = heldOf(held, id, listed, news, turns);

  if (now !== held) {
    setHeld(now);
  }

  return now;
}

// What the tab lists, and the reviews among it, and which threads there's something new in, by their IDs.
function useListed(
  shown: ShownProps,
  failure: FailureSaid | undefined,
): { reviews: PullReview[]; news: ReadonlySet<string>; listed: PullListed } {
  const { pull, threads, replies, seen } = shown;
  const { read } = pull;
  const { listed } = threads;
  const { pending } = replies;
  const { notes } = useContext(SendsThreadsContext);
  const turns = useMemo(() => read && turnsOf(read, notes), [read, notes]);
  const news = useMemo(() => newsOf(read, seen), [read, seen]);
  const held = useHeld(threads, news, turns);

  return useMemo(() => {
    const reviews = reviewersOf(read?.reviews ?? []);

    return {
      reviews,
      news: newsShown(read, seen, held),
      listed: {
        notice: noticeButtons(failure),
        reviews: reviews.map(({ id }) => id),
        sections: threadsBySection(listed, turns, held),
        strays: straysOf(listed, pending),
      },
    };
  }, [failure, read, listed, pending, seen, turns, held]);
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
// commits aren't here, if any, over what was read of it, if anything was.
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
      <BehindNotice theme={props.theme} />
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

  const { reviews, news, listed } = useListed(props, wrong);
  const order = useMemo(() => pullPlaces(listed, collapsed, replies), [listed, collapsed, replies]);

  useLayoutEffect(() => {
    focus.lists({ shown: order, all: pullPlaces(listed, [], replies) });
  }, [focus, order, listed, replies]);

  useEffect(() => {
    onOpened();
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
