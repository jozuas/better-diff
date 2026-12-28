import type { ReactElement } from "react";
import { useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";

import { commentIn, replyIn } from "./being-written";
import { pageHere, unclaimed } from "./comment-pulls";
import { CommentedDiffs } from "./commented-diffs";
import { Drafts } from "./drafting";
import { useListener } from "./keyboard";
import { ListedFiles } from "./listed-files";
import type { ListedFilesProps } from "./listed-files";
import { NotedPlaces } from "./noted-places";
import { PlacedThreads } from "./placed-threads";
import { PullReadContext } from "./pull-context";
import { Reviewing } from "./review";
import type { ReviewProviderProps } from "./review";
import { ThreadSending } from "./send-threads";
import { markedThread, ThreadFocusContext, threadFocus } from "./thread-focus";
import { seenOn } from "./thread-news";
import type { ReviewState } from "./workspace-review";

type OnChange = ReviewState["onChange"];

// Has the workspace keep the resolved threads the viewer goes to, where there's something new in them,
// once what shows them has rendered with focus there.
function SeenThreads({ seen, onChange }: Pick<ReviewState, "seen" | "onChange">): null {
  const { read } = useContext(PullReadContext);
  const focused = useContext(ThreadFocusContext);
  const id = useSyncExternalStore(focused.subscribe, focused.state);
  const thread = useMemo(() => seenOn(id, read, seen), [id, read, seen]);

  useEffect(() => {
    if (thread !== undefined) {
      onChange({ kind: "seen", thread });
    }
  }, [thread, onChange]);

  return null;
}

// What changes the review, which has the comments the view makes before it's known which pull request the
// branch has be for that one, once it is.
function useClaiming(pending: ReviewProviderProps["pending"], onChange: OnChange): OnChange {
  const pull = useContext(PullReadContext);
  const page = pageHere(pull);
  const { isKnown } = pull;
  const without = useMemo(() => unclaimed(), []);

  useEffect(() => {
    const claims = isKnown ? without.claims(pending, page) : [];

    if (claims.length > 0) {
      onChange(...claims);
    }
  }, [without, isKnown, page, pending, onChange]);

  return useCallback(
    (...changes) => {
      if (!isKnown) {
        without.made(changes);
      }

      onChange(...changes);
    },
    [without, isKnown, onChange],
  );
}

interface ProvidedProps
  extends ReviewProviderProps, Pick<ListedFilesProps, "compared" | "changes"> {}

// The review, with the pull request's threads where they are here, which of them has focus, what sends
// them to an agent, what's being written, what's read of the files that comments are on, and where
// those go on the pull request.
export function ReviewProvider({ compared, changes, ...props }: ProvidedProps): ReactElement {
  const focused = useMemo(() => threadFocus(), []);
  const { pending } = props;
  const onChange = useClaiming(pending, props.onChange);

  useListener(props.panel, "focusin", ({ target }) => {
    focused.on(markedThread(target));
  });

  return (
    <ThreadFocusContext value={focused}>
      <SeenThreads seen={props.seen} onChange={props.onChange} />
      <Drafts workspace={props.workspace} comments={pending}>
        {(drafting) => (
          <ListedFiles
            {...props}
            comments={pending}
            compared={compared}
            changes={changes}
            writing={drafting.draft.writing}
          >
            {(listed) => (
              <PlacedThreads {...props} listed={listed} replying={replyIn(drafting.draft.writing)}>
                {(threads) => (
                  <ThreadSending
                    {...props}
                    threads={threads}
                    replying={replyIn(drafting.draft.writing)?.thread}
                  >
                    <CommentedDiffs {...props} comments={pending} writing={drafting.draft.writing}>
                      {(commented) => (
                        <NotedPlaces
                          {...props}
                          all={pending}
                          writing={commentIn(drafting.draft.writing)}
                          branch={commented.branch}
                        >
                          <Reviewing
                            {...props}
                            onChange={onChange}
                            listed={listed}
                            threads={threads}
                            drafting={drafting}
                            commented={commented}
                          />
                        </NotedPlaces>
                      )}
                    </CommentedDiffs>
                  </ThreadSending>
                )}
              </PlacedThreads>
            )}
          </ListedFiles>
        )}
      </Drafts>
    </ThreadFocusContext>
  );
}
