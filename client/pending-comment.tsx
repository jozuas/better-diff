import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext } from "react";

import { deleteComment } from "./actions";
import type { LineComments } from "./commenting";
import type { CommentTarget, ReviewComment } from "./comments";
import { sendsAlone } from "./going";
import { LinesChanged } from "./lines-changed";
import { PendingCard } from "./pending-card";
import { commentDescribed } from "./pending-said";
import { PlaceNotesContext } from "./place-notes";
import { PullThreadsContext } from "./pull-context";
import type { Quotes } from "./quoted-lines";
import type { Review } from "./review-context";
import { pendingMark } from "./unfinished";

interface PendingCommentProps {
  comment: ReviewComment;
  review: Review;
  // Whether the last line it's on is removed.
  isRemoved: boolean;
  // Moves focus back to the lines the comment's on, or without it, to their hunk's bar.
  onLines: ((comment?: CommentTarget) => void) | undefined;
  linesOn: LineComments["linesOn"];
  quotes: Quotes;
  theme: PluginTheme;
}

// A comment not yet sent, whose key that deletes it moves focus back to its lines, and whose button
// that does, to their hunk's bar.
export function PendingComment({
  comment,
  review,
  isRemoved,
  onLines,
  linesOn,
  quotes,
  theme,
}: PendingCommentProps): ReactElement {
  const threads = useContext(PullThreadsContext);
  const { pending } = useContext(PlaceNotesContext);

  const note = pending.get(comment.id);

  function toLines(): void {
    onLines?.(comment);
  }

  return (
    <PendingCard
      shown={comment.id}
      mark={pendingMark(comment)}
      kind="review comment"
      target={comment}
      on={linesOn?.(comment)}
      changed={
        <LinesChanged
          change={review.changes.pending.get(comment.id)}
          quotes={quotes}
          theme={theme}
        />
      }
      body={comment.body}
      described={commentDescribed(comment, { isRemoved, body: comment.body, note: note?.said })}
      note={note}
      face={deleteComment}
      review={review}
      onLines={toLines}
      onEdit={() => {
        review.onEdit(comment, "line");
      }}
      onDelete={() => {
        review.onDelete(comment.id);
      }}
      onSend={sendsAlone(comment, review.onSend)}
      onDeleted={(keyed) => {
        onLines?.(keyed ? comment : undefined);
      }}
      onGone={() => {
        toLines();
        threads?.onGone(comment);
      }}
      theme={theme}
    />
  );
}
