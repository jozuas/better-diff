import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, ReactElement, ReactNode, SetStateAction } from "react";
import { useCallback, useContext, useMemo, useState } from "react";
import { View } from "react-native";

import { settlePostingRpc } from "../shared/posting";
import type { Verdict } from "../shared/posting";
import type { ReviewComment } from "../shared/review";
import { noticeFor, onceClosed, shownOnce, stillTold, toldNow } from "./last-told";
import type { LastTold } from "./last-told";
import { oneAtATime } from "./one-at-a-time";
import { settledAsked, settledQuery } from "./posting-queries";
import type { Settled, Settling } from "./posting-queries";
import { cameSaid } from "./posting-said";
import { openness, sayingOf, toastOptions } from "./posting-told";
import type { ReviewNotice, Told } from "./posting-told";
import { PullReadContext } from "./pull-context";
import { pullKey } from "./pull-request";
import type { Trying } from "./review-view";
import { saidPlain } from "./said-words";
import { isShown } from "./shown";

// What an attempt to send or post the review came to: what to say of it, if anything yet, and whether
// that was all of it, so that the review closes.
interface AttemptEnd {
  told: Told | undefined;
  isOver: boolean;
}

// The attempts to send a workspace's review to an agent, or post it to its pull request, which outlive
// the review's panel, each made alone, with what else of it does.
export interface Attempts extends Trying {
  // What makes one that sends it, unless another's being made.
  onSending: (send: () => Promise<AttemptEnd>) => Promise<void>;
  // What makes one that posts it.
  onPosting: (post: () => Promise<AttemptEnd>) => Promise<void>;
  // Says it in the review while that's open, and else in a toast.
  tell: (told: Told) => void;
  // Has nothing more be said of the last.
  onDismiss: () => void;
  // Has what's told be told in the review until the function it returns is called.
  onOpen: () => () => void;
  // Whether what they left where they stopped in between is settled.
  settled: Settled;
  // Has it not be until it's asked again what came of the attempt with the ID, or with none, of the
  // first there is, as once the review may have been posted.
  onUnsettled: (attempt: string | null) => void;
  // Changes the verdict to post it with.
  onVerdict: (verdict: Verdict) => void;
  // Has the verdict be what it starts as, and nothing sent before be restored, as a review's been posted.
  onPosted: () => void;
}

interface PostAttemptsProps {
  workspace: string;
  // The comments pending.
  comments: readonly Pick<ReviewComment, "id">[];
  // Runs once a review's been posted.
  onPosted: () => void;
  // What shows the review.
  children: (attempts: Attempts) => ReactNode;
}

interface LastTelling {
  last: ReviewNotice | undefined;
  setTold: Dispatch<SetStateAction<LastTold | undefined>>;
}

// What's said of the last attempt to post the review to the pull request with the key, or to send it, and
// what changes that. Once it's no longer so, it isn't said again, whatever's pending since.
function useLastTold(pull: string, comments: PostAttemptsProps["comments"]): LastTelling {
  const { read, asOf } = useContext(PullReadContext);
  const [told, setTold] = useState<LastTold>();
  const still = stillTold(told, comments, { pull, read, asOf });

  if (still !== told) {
    setTold(still);
  }

  return { last: noticeFor(still, pull), setTold };
}

// The verdict chosen to post the review with to the pull request with the key, if one is, which none is
// for another.
function useVerdict(pull: string): [Verdict | undefined, (verdict?: Verdict) => void] {
  const [chosen, setChosen] = useState<{ pull: string; verdict: Verdict | undefined }>();

  return [
    chosen?.pull === pull ? chosen.verdict : undefined,
    (verdict) => {
      setChosen({ pull, verdict });
    },
  ];
}

// The attempts made in the panel. As it opens, what those before left where they stopped in between is
// settled, once the workspace's pull request is known, and while it can't be, it's tried again, but
// while Paseo hides the panel. Once it can, what came of it is said, and the pull request's threads are
// read again.
export function PostAttempts({
  workspace,
  comments,
  onPosted: onAnyPosted,
  children,
}: PostAttemptsProps): ReactElement {
  const { pullRequest, onRefresh } = useContext(PullReadContext);
  const client = useQueryClient();
  const toast = useToast();
  const settle = useRpc(settlePostingRpc);
  const [shows, setShows] = useState(false);
  const [sending, setSending] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const { isOpen, open } = useMemo(() => openness(), []);
  const attempts = useMemo(() => oneAtATime(setSending), []);
  const pull = pullKey(pullRequest);
  const { last, setTold } = useLastTold(pull, comments);
  const [verdict, onVerdict] = useVerdict(pull);

  const onOpen = useCallback(() => {
    const close = open();

    setTold(shownOnce);

    return () => {
      close();
      setTold(onceClosed);
    };
  }, [open, setTold]);

  function tellIn(came: Told, showsReview: boolean): void {
    const { toasts, last: notice } = sayingOf(came, showsReview);

    for (const toasted of toasts) {
      toast.show(saidPlain(toasted.toast), toastOptions(toasted));
    }

    setTold(toldNow(notice, pull, showsReview));
  }

  function tell(came: Told): void {
    tellIn(came, isOpen());
  }

  function onPosted(): void {
    onVerdict();
    onAnyPosted();
  }

  const query = settledQuery(workspace, pullRequest, shows, settle, (came, of) => {
    tell(cameSaid(came, of));

    if (came?.kind === "posted") {
      onPosted();
    }

    void onRefresh();
  });

  const settled = useQuery(query);

  async function run(attempt: () => Promise<AttemptEnd>): Promise<void> {
    await attempts.run(async () => {
      setTold(undefined);

      const { told: came, isOver } = await attempt();

      if (came !== undefined) {
        tellIn(came, isOpen() && !isOver);
      }
    });
  }

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        setShows(isShown(layout));
      }}
    >
      {children({
        sending,
        onSending: run,
        isPosting,
        onPosting: async (post) => {
          await run(async () => {
            setIsPosting(true);

            try {
              return await post();
            } finally {
              setIsPosting(false);
            }
          });
        },
        tell,
        last,
        onDismiss: () => {
          setTold(undefined);
        },
        onOpen,
        settled: settledAsked(settled),
        onUnsettled: (attempt) => {
          const left: Settling = { isSettled: false, attempt };

          client.setQueryData(query.queryKey, left);
          void client.invalidateQueries({ queryKey: query.queryKey });
        },
        verdict: verdict ?? "COMMENT",
        onVerdict,
        onPosted,
      })}
    </View>
  );
}
