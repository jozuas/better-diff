import type { ReactElement, ReactNode } from "react";
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";

import type { GitHubFailure } from "../shared/github";
import { useReadable } from "./answering";
import { askedNow, askPressed, isToAsk, questionShown } from "./asking";
import type { Asking } from "./asking";
import { LeftBehindContext } from "./left-behind";
import { answerOf, questionOf } from "./post-question";
import type { PostQuestion, ToAsk } from "./post-question";
import { PullApartContext } from "./pull-apart";
import { PullReadContext, PullReadingContext, PullThreadsContext } from "./pull-context";
import type { Questions } from "./questions";
import { RepliesContext } from "./replying";
import { ReviewContext } from "./review-context";
import type { Posting, PostingProps } from "./review-posting";
import { reviewView, writtenIn } from "./review-view";
import type { ReviewView } from "./review-view";
import { unreadSaid } from "./unposted-said";
import type { Unsaved } from "./unsaved";
import { useLatest } from "./web";

// What asks before the review's posted, or something of it's deleted.
export interface PostAsking {
  // The question that shows, if one does, and whether it can be answered yet.
  asked: PostQuestion | undefined;
  isReadable: boolean;
  // Whether it's to ask once the pull request has been read again, and it's known what it would post.
  isFinding: boolean;
  // Asks, or answers the question that shows, or posts only the replies, where that's offered.
  press: (which?: "alone") => void;
  // Takes the question back, if one's asked, and says whether one was.
  cancel: () => boolean;
  // Which button asks before it deletes something, if one does.
  armed: string | undefined;
}

// Asks what's to be asked before the review's posted, once the pull request has been read again, unless
// it just was, until it's answered, which posts it, or taken back, or it would be another question. Where
// the pull request couldn't be read, it says why instead.
function usePostAsking(
  toAsk: ToAsk,
  onPost: Posting["onPost"],
  onUnread: (failure: GitHubFailure) => void,
): Omit<PostAsking, "armed"> {
  const [asking, setAsking] = useState<Asking>("nothing");
  const { onOpened } = useContext(PullReadContext);
  const now = askedNow(asking, toAsk, useContext(PullReadingContext));
  const shown = questionShown(now, toAsk);

  function onRead(failure: GitHubFailure | undefined): void {
    setAsking(failure === undefined ? "soon" : "nothing");

    if (failure !== undefined) {
      onUnread(failure);
    }
  }

  const latest = useLatest({ now, onRead });

  if (now !== asking) {
    setAsking(now);
  }

  useEffect(() => {
    const over = new AbortController();

    async function read(): Promise<void> {
      const failure = await onOpened();

      if (!over.signal.aborted) {
        latest.current.onRead(failure);
      }
    }

    if (now === "reading") {
      void read();
    }

    return () => {
      over.abort();
    };
  }, [now, onOpened, latest]);

  const cancel = useCallback(() => {
    setAsking("nothing");

    return latest.current.now !== "nothing";
  }, [latest]);

  const asked = questionOf(toAsk, shown);
  const isReadable = useReadable(asked?.key);

  return {
    asked,
    isReadable,
    isFinding: isToAsk(now),
    press: (which) => {
      const { asking: next, posts } = askPressed(now, toAsk, isReadable);

      setAsking(next);

      if (posts && asked !== undefined) {
        onPost(asked.verdict, answerOf(asked, which));
      }
    },
    cancel,
  };
}

// Which button asks for confirmation now, before something's deleted, if one does, one question asked at a
// time of those and the one asked before the review's posted, and closing the review takes it back.
function useArmed(
  { subscribe, state, cancel }: Questions,
  cancelPosting: PostAsking["cancel"],
): string | undefined {
  const armed = useSyncExternalStore(subscribe, () => state().armed);

  useEffect(() => {
    if (armed !== undefined) {
      cancelPosting();
    }
  }, [armed, cancelPosting]);

  useEffect(
    () => () => {
      cancel();
    },
    [cancel],
  );

  return armed;
}

interface ReviewAskingProps extends PostingProps {
  posting: Posting;
  // What's being written that isn't part of the review, if anything.
  unsaved: Unsaved | undefined;
  // How many files' changes here aren't committed.
  uncommitted: number;
  // The review, as it shows, by what can be done with it now.
  children: (view: ReviewView, asking: PostAsking) => ReactNode;
}

// What the review shows by what can be done with it now, and what asks before it's posted.
export function ReviewAsking({ posting, children, ...props }: ReviewAskingProps): ReactElement {
  const view = reviewView({
    ...posting,
    ...props,
    trying: props.attempts,
    written: writtenIn(useContext(ReviewContext), useContext(RepliesContext)),
    apart: useContext(PullApartContext),
    listedFor: useContext(LeftBehindContext).groups.map(({ number }) => number),
    hasLate: useContext(LeftBehindContext).late.length > 0,
    threads: useContext(PullThreadsContext)?.listed ?? [],
  });

  const { pullRequest } = view;

  const asking = usePostAsking(view.asks, posting.onPost, (failure) => {
    if (pullRequest !== undefined) {
      props.attempts.tell(unreadSaid(failure, pullRequest));
    }
  });

  const armed = useArmed(props.questions, asking.cancel);

  return <>{children(view, { ...asking, armed })}</>;
}
