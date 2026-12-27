import { useWorkspace } from "@getpaseo/plugin/client";
import type { ReactNode } from "react";
import { useContext, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import type { HeldDraft } from "./being-written";
import type { ReviewComment } from "./comments";
import { draftStore } from "./draft-store";
import type { DraftStore } from "./draft-store";
import type { DraftBox } from "./drafts";
import { leftDrafts } from "./left-drafts";
import { KeptRepliesContext } from "./replying";
import { pageStorage, usePageHide } from "./window-events";
import { newWriter } from "./writing";

// What's being written in a view, as it's shown, and its box.
export interface Drafting {
  drafts: DraftStore;
  draft: HeldDraft;
  box: DraftBox;
}

interface DraftsProps {
  workspace: string;
  // Those pending.
  comments: readonly ReviewComment[];
  // What shows what's being written.
  children: (drafting: Drafting) => ReactNode;
}

// What's being written in a view of the workspace, one at a time, which goes on in its next view
// once this one goes, as by closing, or with its page, where that would lose words.
export function Drafts({ workspace, comments, children }: DraftsProps): ReactNode {
  const drafts = useMemo(
    () => draftStore(leftDrafts(workspace, newWriter(), pageStorage)),
    [workspace],
  );

  const draft = useSyncExternalStore(drafts.subscribe, drafts.shown);
  const kept = useContext(KeptRepliesContext);
  // Whether the comments and the replies pending are known, as they are once the workspace is.
  const isKnown = useWorkspace(workspace, () => true) === true;

  usePageHide(drafts.leave);
  useEffect(() => drafts.leave, [drafts]);

  useEffect(() => {
    if (isKnown) {
      drafts.resume();
    }
  }, [isKnown, drafts]);

  useLayoutEffect(() => {
    drafts.keepTo(comments, kept?.replies ?? []);
  }, [drafts, comments, kept]);

  const asks = draft.losing === "asked";

  const box = useMemo(() => {
    const { written, onWrite, onCancel } = drafts;

    return { written, onWrite, asks, onCancel };
  }, [drafts, asks]);

  return <>{children({ drafts, draft, box })}</>;
}
