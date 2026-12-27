import type { ReactElement } from "react";
import { useMemo } from "react";

import { useListener } from "./keyboard";
import { PlacedThreads } from "./placed-threads";
import { Reviewing } from "./review";
import type { ReviewProviderProps } from "./review";
import { ThreadSending } from "./send-threads";
import { markedThread, ThreadFocusContext, threadFocus } from "./thread-focus";

// The review, with the pull request's threads where they are here, which of them has focus, and what
// sends them to an agent.
export function ReviewProvider(props: ReviewProviderProps): ReactElement {
  const focused = useMemo(() => threadFocus(), []);

  useListener(props.panel, "focusin", ({ target }) => {
    focused.on(markedThread(target));
  });

  return (
    <ThreadFocusContext value={focused}>
      <PlacedThreads {...props}>
        {(threads) => (
          <ThreadSending {...props} threads={threads}>
            <Reviewing {...props} threads={threads} />
          </ThreadSending>
        )}
      </PlacedThreads>
    </ThreadFocusContext>
  );
}
