import type { ReactElement } from "react";
import { useMemo } from "react";

import { commentIn, replyIn } from "./being-written";
import { CommentedDiffs } from "./commented-diffs";
import { Drafts } from "./drafting";
import { useListener } from "./keyboard";
import { ListedFiles } from "./listed-files";
import type { ListedFilesProps } from "./listed-files";
import { NotedPlaces } from "./noted-places";
import { PlacedThreads } from "./placed-threads";
import { Reviewing } from "./review";
import type { ReviewProviderProps } from "./review";
import { ThreadSending } from "./send-threads";
import { markedThread, ThreadFocusContext, threadFocus } from "./thread-focus";

interface ProvidedProps
  extends ReviewProviderProps, Pick<ListedFilesProps, "compared" | "changes"> {}

// The review, with the pull request's threads where they are here, which of them has focus, what sends
// them to an agent, what's being written, what's read of the files that comments are on, and where
// those go on the pull request.
export function ReviewProvider({ compared, changes, ...props }: ProvidedProps): ReactElement {
  const focused = useMemo(() => threadFocus(), []);

  useListener(props.panel, "focusin", ({ target }) => {
    focused.on(markedThread(target));
  });

  return (
    <ThreadFocusContext value={focused}>
      <Drafts {...props}>
        {(drafting) => (
          <ListedFiles
            {...props}
            compared={compared}
            changes={changes}
            writing={drafting.draft.writing}
          >
            {(listed) => (
              <PlacedThreads {...props} listed={listed} replying={replyIn(drafting.draft.writing)}>
                {(threads) => (
                  <ThreadSending {...props} threads={threads}>
                    <CommentedDiffs {...props} writing={drafting.draft.writing}>
                      {(commented) => (
                        <NotedPlaces
                          {...props}
                          writing={commentIn(drafting.draft.writing)}
                          branch={commented.branch}
                        >
                          <Reviewing
                            {...props}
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
