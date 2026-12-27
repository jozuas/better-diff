import type { Reply } from "../shared/replies";
import { leftOrAsked, nothingWritten, stillWritten, writtenOf } from "./being-written";
import type { BeingWritten, HeldDraft } from "./being-written";
import type { ReviewComment } from "./comments";
import type { DraftBox } from "./drafts";
import type { LeftDrafts } from "./left-drafts";

// What's being written in a view, one at a time, which its box reads and writes.
export interface DraftStore extends Omit<DraftBox, "asks"> {
  now: () => HeldDraft;
  // It as it's shown: the same while only more is written of it, and what hears that it's another,
  // or that leaving it loses words now, or asks, until the function it gives is called.
  shown: () => HeldDraft;
  subscribe: (listener: () => void) => () => void;
  put: (draft: HeldDraft) => void;
  end: () => void;
  // Has it be as it is while the comments and the replies are those pending.
  keepTo: (comments: readonly ReviewComment[], replies: readonly Reply[]) => void;
  // Has it be what's given, while the same is written of it.
  keepAs: (writing: BeingWritten) => void;
  // Goes on with what a view of the workspace left, if any did, once what's pending is known, unless
  // words would be lost for it.
  resume: () => void;
  // Leaves it for the workspace's next view, as this one goes.
  leave: () => void;
}

export function draftStore(left: LeftDrafts): DraftStore {
  const listeners = new Set<() => void>();
  let now = nothingWritten;
  let shown = nothingWritten;

  function put(draft: HeldDraft): void {
    now = draft;

    if (shown.writing !== draft.writing || shown.losing !== draft.losing) {
      shown = draft;

      for (const listener of listeners) {
        listener();
      }
    }
  }

  return {
    now: () => now,
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    put,
    end: () => {
      put(nothingWritten);
    },
    onCancel: () => {
      put(leftOrAsked(now));
    },
    written: () => now.text,
    onWrite: (text) => {
      if (now.writing !== undefined) {
        put(writtenOf(now.writing, text));
      }
    },
    keepTo: (comments, replies) => {
      put(stillWritten(now, { comments, replies }));
    },
    keepAs: (writing) => {
      if (now.writing !== undefined) {
        put({ ...now, writing });
      }
    },
    resume: () => {
      if (now.losing === "same") {
        put(left.take() ?? now);
      }
    },
    leave: () => {
      left.leave(now);
    },
  };
}
