import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, ReactElement, ReactNode, SetStateAction } from "react";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { View } from "react-native";

import { startedAttempt } from "../shared/attempts-kept";
import { postingToldRpc, settlePostingRpc } from "../shared/posting";
import type { Came, PostedTo, Verdict } from "../shared/posting";
import { pullKey } from "../shared/pull-request";
import { attemptsMade } from "./attempts-made";
import type { ReviewComment } from "./comments";
import { noticeFor, onceClosed, shownOnce, stillTold, toldNow } from "./last-told";
import type { LastTold, PendingNow } from "./last-told";
import { oneAtATime } from "./one-at-a-time";
import { settledAsked, settledQuery } from "./posting-queries";
import type { SettledNow, Settling } from "./posting-queries";
import { cameSaid } from "./posting-said";
import { openness, sayingOf, toastOptions } from "./posting-told";
import type { ReviewNotice, Told } from "./posting-told";
import { PullReadContext } from "./pull-context";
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
// the review's panel, each made alone, with what else of it does, and whether what they left where they
// stopped in between is settled.
export interface Attempts extends Trying, SettledNow {
  // What makes one that sends it, unless another's being made.
  onSending: (send: () => Promise<AttemptEnd>) => Promise<void>;
  // What makes one that posts it, by its ID.
  onPosting: (attempt: string, post: () => Promise<AttemptEnd>) => Promise<void>;
  // Says it in the review while that's open, and else in a toast.
  tell: (told: Told) => void;
  // Has nothing more be said of the last.
  onDismiss: () => void;
  // Has what's told be told in the review until the function it returns is called.
  onOpen: () => () => void;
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
  // What's pending.
  pending: PendingNow & { comments: readonly ReviewComment[] };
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
function useLastTold(pull: string, pending: PendingNow): LastTelling {
  const { read, asOf } = useContext(PullReadContext);
  const [told, setTold] = useState<LastTold>();
  const still = stillTold(told, pending, { pull, read, asOf });

  if (still !== told) {
    setTold(still);
  }

  return { last: noticeFor(still, pull, read), setTold };
}

// The verdict to post the review with to the pull request with the key: the one chosen, if one is, which
// none is for another.
function useVerdict(pull: string): [Verdict, (verdict?: Verdict) => void] {
  const [chosen, setChosen] = useState<{ pull: string; verdict: Verdict }>();

  return [
    chosen?.pull === pull ? chosen.verdict : "COMMENT",
    (verdict = "COMMENT") => {
      setChosen({ pull, verdict });
    },
  ];
}

// Of all of the page's panels.
const made = attemptsMade();

// What has the workspace keep that what came of the attempt, if it's of one, has been told, so that no panel
// opened later tells it.
function useKeepTold(workspace: string): (attempt: string | null) => void {
  const told = useRpc(postingToldRpc);

  async function keep(attempt: string): Promise<void> {
    try {
      await told({ workspace, attempt });
    } catch {
      // A panel opened later tells it again.
    }
  }

  return (attempt) => {
    if (attempt !== null) {
      made.said(attempt);
      void keep(attempt);
    }
  };
}

// Whether posting's settled, asked again as the workspace says that a review's being posted, but by this
// page, and what has it be asked what came of an attempt. Says what came of one but of this page's, once.
function useSettled(
  workspace: string,
  shows: boolean,
  onCame: (came: Came | null, pullRequest: PostedTo, attempt: string | null) => void,
): SettledNow & Pick<Attempts, "onUnsettled"> {
  const { pullRequest } = useContext(PullReadContext);
  const client = useQueryClient();
  const settle = useRpc(settlePostingRpc);
  const started = useWorkspace(workspace, ({ metadata }) => startedAttempt(metadata));

  const query = settledQuery(workspace, pullRequest, shows, settle, (came, to, attempt) => {
    if (made.isOthers(attempt)) {
      onCame(came, to, attempt);
    }
  });

  const asked = useQuery(query);
  const { refetch } = asked;

  useEffect(() => {
    if (shows && made.isOthers(started)) {
      void refetch({ cancelRefetch: false });
    }
  }, [shows, started, refetch]);

  return {
    ...settledAsked(asked),
    onUnsettled: (attempt) => {
      const left: Settling = { isSettled: false, attempt };

      client.setQueryData(query.queryKey, left);
      void client.invalidateQueries({ queryKey: query.queryKey });
    },
  };
}

// The attempts made in the panel. As it opens, what those before left where they stopped in between is
// settled, once the workspace's pull request is known, and while it can't be, it's tried again, but
// while Paseo hides the panel. Once it can, what came of it is said, and the pull request's threads are
// read again. One that another client makes, or this one did before its page reloaded, is as one made
// here until then.
export function PostAttempts({
  workspace,
  pending,
  onPosted: onAnyPosted,
  children,
}: PostAttemptsProps): ReactElement {
  const { pullRequest, onRefresh } = useContext(PullReadContext);
  const toast = useToast();
  const [shows, setShows] = useState(false);
  const [sending, setSending] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const { isOpen, open } = useMemo(() => openness(), []);
  const attempts = useMemo(() => oneAtATime(setSending), []);
  const pull = pullKey(pullRequest);
  const { last, setTold } = useLastTold(pull, pending);
  const [verdict, onVerdict] = useVerdict(pull);

  const onOpen = useCallback(() => {
    const close = open();

    setTold(shownOnce);

    return () => {
      close();
      setTold(onceClosed);
    };
  }, [open, setTold]);

  // Whether the review of the pull request with the key shows.
  function showsOf(of: string): boolean {
    return isOpen() && of === pull;
  }

  // Says what came of what was sent, or posted to the pull request with the key, if there's anything to say.
  function tellOf(of: string, came: Told | undefined, showsReview: boolean): void {
    if (came === undefined) {
      return;
    }

    const { toasts, last: notice } = sayingOf(came, showsReview);

    for (const toasted of toasts) {
      toast.show(saidPlain(toasted.toast), toastOptions(toasted));
    }

    setTold(toldNow(notice, of, showsReview));
  }

  function tell(came: Told): void {
    tellOf(pull, came, isOpen());
  }

  // The verdict is for the branch's pull request, which it needn't have been.
  function onPostedTo(of: string): void {
    if (of === pull) {
      onVerdict();
    }

    onAnyPosted();
  }

  const keepTold = useKeepTold(workspace);

  const { settled, unchecked, onUnsettled } = useSettled(workspace, shows, (came, to, attempt) => {
    const of = pullKey(to);

    tellOf(of, cameSaid(came, to, pending.comments), showsOf(of));
    keepTold(attempt);

    if (came?.kind === "posted") {
      onPostedTo(of);
    }

    void onRefresh();
  });

  async function run(attempt: () => Promise<AttemptEnd>): Promise<void> {
    await attempts.run(async () => {
      setTold(undefined);

      const { told: came, isOver } = await attempt();

      tellOf(pull, came, isOpen() && !isOver);
    });
  }

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        setShows(isShown(layout));
      }}
    >
      {children({
        sending: sending || settled === "posting",
        onSending: run,
        isPosting: isPosting || settled === "posting",
        onPosting: async (attempt, post) => {
          await run(async () => {
            setIsPosting(true);

            try {
              const end = await made.make(attempt, post);

              if (end.told !== undefined) {
                keepTold(attempt);
              }

              return end;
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
        settled,
        unchecked,
        onUnsettled,
        verdict,
        onVerdict,
        onPosted: () => {
          onPostedTo(pull);
        },
      })}
    </View>
  );
}
