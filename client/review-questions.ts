import { useEffect, useSyncExternalStore } from "react";

import { editorKeyUp } from "./comments";
import { useKeyUp } from "./keyboard";
import type { Questions } from "./questions";
import type { PostAsking } from "./review-asking";

// Which button asks for confirmation now, before something's deleted, if one does.
export function useArmed({ subscribe, state }: Questions): string | undefined {
  return useSyncExternalStore(subscribe, () => state().armed);
}

// Has one question asked at a time in the review with the id, of those its buttons ask before they
// delete something and the one asked before it's posted, and Escape take that back rather than close the
// review, as the panel's does, and closing the review take it back.
export function useReviewQuestions(
  id: string,
  { cancel }: Questions,
  { cancel: cancelPosting }: PostAsking,
  armed: string | undefined,
): void {
  function takeBack(): boolean {
    return cancelPosting() || cancel();
  }

  useKeyUp(id, (event) => {
    if (editorKeyUp(event) === "cancel" && takeBack()) {
      event.stopPropagation();
    }
  });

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
}
