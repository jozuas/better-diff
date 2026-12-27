import type { ReactElement } from "react";
import { useMemo } from "react";

import { replyIn } from "./being-written";
import { CommentedDiffs } from "./commented-diffs";
import { Drafts } from "./drafting";
import { useListener } from "./keyboard";
import { PlacedThreads } from "./placed-threads";
import { Reviewing } from "./review";
import type { ReviewProviderProps } from "./review";
import { ThreadSending } from "./send-threads";
import { markedThread, ThreadFocusContext, threadFocus } from "./thread-focus";

// The review, with the pull request's threads where they are here, which of them has focus, what sends
// them to an agent, what's being written, and what's read of the files that comments are on.
export function ReviewProvider(props: ReviewProviderProps): ReactElement {
  const focused = useMemo(() => threadFocus(), []);

  useListener(props.panel, "focusin", ({ target }) => {
    focused.on(markedThread(target));
  });

  return (
    <ThreadFocusContext value={focused}>
      <Drafts {...props}>
        {(drafting) => (
          <PlacedThreads {...props} replying={replyIn(drafting.draft.writing)}>
            {(threads) => (
              <ThreadSending {...props} threads={threads}>
                <CommentedDiffs {...props} writing={drafting.draft.writing}>
                  {(commented) => (
                    <Reviewing
                      {...props}
                      threads={threads}
                      drafting={drafting}
                      commented={commented}
                    />
                  )}
                </CommentedDiffs>
              </ThreadSending>
            )}
          </PlacedThreads>
        )}
      </Drafts>
    </ThreadFocusContext>
  );
}
