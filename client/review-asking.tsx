import type { ReactElement, ReactNode } from "react";
import { useCallback, useContext, useEffect, useState } from "react";

import { askedNow, askPressed, questionShown } from "./asking";
import type { Asking } from "./asking";
import { questionOf } from "./post-question";
import type { PostQuestion, ToAsk } from "./post-question";
import { PullApartContext } from "./pull-apart";
import { PullThreadsContext } from "./pull-context";
import { RepliesContext } from "./replying";
import { ReviewContext } from "./review-context";
import type { Posting, PostingProps } from "./review-posting";
import { reviewView, writtenIn } from "./review-view";
import type { ReviewView } from "./review-view";
import type { Unsaved } from "./unsaved";
import { useLatest } from "./web";

// How long a question shows before anything answers it, in milliseconds, so that a press meant for what
// was there before it, as the second of two quick ones, doesn't.
const readIn = 400;

// What asks before the review's posted.
export interface PostAsking {
  // The question that shows, if one does, and whether it can be answered yet.
  asked: PostQuestion | undefined;
  isReadable: boolean;
  // Whether it's to ask once it's known what it would post.
  isFinding: boolean;
  // Asks, or answers the question that shows.
  press: () => void;
  // Takes the question back, if one's asked, and says whether one was.
  cancel: () => boolean;
}

// Asks what's to be asked before the review's posted, until it's answered, which posts it, or taken
// back, or it would be another question.
function usePostAsking(toAsk: ToAsk, onPost: (question: PostQuestion) => void): PostAsking {
  const [asking, setAsking] = useState<Asking>("nothing");
  const [readable, setReadable] = useState<string>();
  const now = askedNow(asking, toAsk);
  const shown = questionShown(now, toAsk);
  const latest = useLatest(now);

  if (now !== asking) {
    setAsking(now);
  }

  useEffect(() => {
    if (shown === undefined) {
      return () => {};
    }

    const wait = setTimeout(() => {
      setReadable(shown);
    }, readIn);

    return () => {
      clearTimeout(wait);
      setReadable(undefined);
    };
  }, [shown]);

  const cancel = useCallback(() => {
    setAsking("nothing");

    return latest.current !== "nothing";
  }, [latest]);

  const asked = questionOf(toAsk, shown);
  const isReadable = asked !== undefined && readable === asked.key;

  return {
    asked,
    isReadable,
    isFinding: now === "soon",
    press: () => {
      const { asking: next, posts } = askPressed(now, toAsk, isReadable);

      setAsking(next);

      if (posts && asked !== undefined) {
        onPost(asked);
      }
    },
    cancel,
  };
}

interface ReviewAskingProps extends PostingProps {
  posting: Posting;
  // What's being written that isn't part of the review, if anything.
  unsaved: Unsaved | undefined;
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
    threads: useContext(PullThreadsContext)?.listed ?? [],
  });

  const asking = usePostAsking(view.asks, ({ verdict, review }) => {
    posting.onPost(verdict, review);
  });

  return <>{children(view, asking)}</>;
}
