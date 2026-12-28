import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useRef } from "react";
import { View } from "react-native";

import { isUnfinished } from "../shared/unfinished";
import { CommentEditor } from "./comment-editor";
import type { DraftInput } from "./comment-editor";
import { useCommentStyles } from "./comment-styles";
import type { LineComments } from "./commenting";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import { KeyboardFocusContext } from "./focus";
import { commentsMark, usePageMenu } from "./keyboard";
import { LinesChanged } from "./lines-changed";
import { lineMark } from "./marked";
import { PendingComment } from "./pending-comment";
import { commentDescribed } from "./pending-said";
import { PullThreadCard } from "./pull-thread";
import type { Quotes } from "./quoted-lines";
import { ReviewContext } from "./review-context";
import type { Review } from "./review-context";
import { LineAboveContext } from "./show-box";
import type { Thread } from "./under-line";

interface EditedCommentProps {
  comment: ReviewComment;
  editing: Editing;
  isRemoved: boolean;
  quotes: Quotes;
  review: Review;
  theme: PluginTheme;
}

// Where the comment is edited, under its line, which keys that move focus to it move
// focus into. Focus goes back to the comment once it's saved or left.
function EditedComment({
  comment,
  editing,
  isRemoved,
  quotes,
  review,
  theme,
}: EditedCommentProps): ReactElement {
  const { id } = comment;
  const input = useRef<DraftInput>(null);
  const focus = useContext(KeyboardFocusContext);

  useLayoutEffect(
    () =>
      focus.addComment(id, {
        focus: () => {
          input.current?.focus();
        },
      }),
    [focus, id],
  );

  return (
    <CommentEditor
      review={review}
      target={editing.target}
      described={commentDescribed(editing.target, { isRemoved })}
      changed={<LinesChanged change={review.changes.written} quotes={quotes} theme={theme} />}
      kept={editing.said}
      isUnfinished={isUnfinished(comment)}
      onLeave={() => {
        focus.backToComment(id);
      }}
      inputRef={input}
      theme={theme}
    />
  );
}

// Whether the line, which is the last a comment's on, is removed, what moves focus back to those, or
// without a comment, to their hunk's bar, what gives them, to mark them, and which of those something was
// on, as they were, show with it.
type OnLines = Pick<LineComments, "isRemoved" | "onLines" | "linesOn" | "quotes">;

interface ThreadCommentProps extends OnLines {
  comment: ReviewComment;
  // The comment being written on its line, if any, which may be an edit of it.
  editing: Editing | undefined;
  review: Review;
  theme: PluginTheme;
}

// The comment, or where it's edited, while it is.
function ThreadComment({ comment, editing, ...shown }: ThreadCommentProps): ReactElement {
  return editing?.id === comment.id ? (
    <EditedComment
      comment={comment}
      editing={editing}
      isRemoved={shown.isRemoved}
      quotes={shown.quotes}
      review={shown.review}
      theme={shown.theme}
    />
  ) : (
    <PendingComment comment={comment} {...shown} />
  );
}

interface NewCommentProps extends Pick<
  EditedCommentProps,
  "isRemoved" | "quotes" | "review" | "theme"
> {
  editing: Editing | undefined;
  // Moves focus back to the lines the comment's on, or without it, to their hunk's bar.
  onLines: ((comment?: CommentTarget) => void) | undefined;
}

// Where a new comment is written on the line, while one is. Focus goes back to its lines from one
// their key started, and else to their hunk's bar, from where it moves on to the comment once saved.
function NewComment({
  editing,
  isRemoved,
  onLines,
  quotes,
  review,
  theme,
}: NewCommentProps): ReactElement | null {
  return editing === undefined || editing.id !== undefined ? null : (
    <CommentEditor
      review={review}
      target={editing.target}
      described={commentDescribed(editing.target, { isRemoved })}
      changed={<LinesChanged change={review.changes.written} quotes={quotes} theme={theme} />}
      onLeave={() => {
        onLines?.(editing.keyed === true ? editing.target : undefined);
      }}
      theme={theme}
    />
  );
}

interface CommentThreadProps extends OnLines {
  // Undefined under a line that has none.
  thread: Thread | undefined;
  // The line's, by its element's id.
  line: string | undefined;
  // Where the line is among those of its file in the worktree.
  place: number | undefined;
  // How far from the left of the line its text starts.
  indent: number;
  theme: PluginTheme;
}

interface ShownThreadProps extends CommentThreadProps {
  thread: Thread;
  review: Review;
}

// The pull request's threads, the comments, and a new one being written. Pressing the pointer in them,
// or a right click, is theirs, rather than the lines'.
function ShownThread({
  thread,
  line,
  place = 0,
  isRemoved,
  onLines,
  linesOn,
  quotes,
  review,
  indent,
  theme,
}: ShownThreadProps): ReactElement {
  const styles = useCommentStyles(theme);
  const id = useId();
  const shown = { review, quotes, theme };
  const ofComment = { ...shown, isRemoved, onLines, linesOn };

  usePageMenu(id);

  return (
    <View
      nativeID={id}
      dataSet={{ ...commentsMark, ...lineMark(place) }}
      style={[styles.thread, { paddingLeft: indent }]}
    >
      <LineAboveContext value={line}>
        {thread.pullThreads.map((on) => (
          <PullThreadCard
            key={on.thread.id}
            on={on}
            onLines={() => {
              onLines?.(on.target);
            }}
            lines={linesOn?.(on.target)}
            {...shown}
          />
        ))}
        {thread.comments.map((comment) => (
          <ThreadComment
            key={comment.id}
            comment={comment}
            editing={thread.editing}
            {...ofComment}
          />
        ))}
      </LineAboveContext>
      <NewComment
        editing={thread.editing}
        isRemoved={isRemoved}
        onLines={onLines}
        quotes={quotes}
        review={review}
        theme={theme}
      />
    </View>
  );
}

// Under a line, the pull request's threads on it, in the order they were started, then the comments
// pending on it, in the order they were made, with the one being edited in its place, and after them
// a new one being written.
export function CommentThread({ thread, ...shown }: CommentThreadProps): ReactElement | null {
  const review = useContext(ReviewContext);

  return review === undefined || thread === undefined ? null : (
    <ShownThread thread={thread} review={review} {...shown} />
  );
}
