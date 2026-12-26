import type { PluginTheme } from "@getpaseo/plugin";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { ReactElement, Ref } from "react";
import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { TextInput as NativeTextInput } from "react-native";

import { bodyOf } from "../shared/review";
import { useCommentStyles } from "./comment-styles";
import { editorKey, editorKeyUp } from "./comments";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import { KeyboardFocusContext } from "./focus";
import { commentsMark, useKeyUp, useKeys, usePageMenu } from "./keyboard";
import { PendingComment, RangeLabel } from "./pending-comment";
import { ReviewContext } from "./review-context";
import type { Review } from "./review-context";
import { TextButton } from "./text-button";
import type { Thread } from "./under-line";

interface CommentEditorProps {
  review: Review;
  // The lines the comment written is on now, where it's written.
  target: CommentTarget;
  // Called once it's saved or left.
  onLeave?: (() => void) | undefined;
  inputRef?: Ref<NativeTextInput> | undefined;
  theme: PluginTheme;
}

// Where a comment is written, with focus once it shows: Comment, or Enter, as in Paseo's message
// box, saves it, unless it's only whitespace, and Cancel, or Escape, as in Paseo's own diff, leaves
// it. It starts with what's written of the comment, which is what the comment edited says, or
// nothing for a new one, until something else is written.
export function CommentEditor({
  review,
  target,
  onLeave,
  inputRef,
  theme,
}: CommentEditorProps): ReactElement {
  const styles = useCommentStyles(theme);
  const [text, setText] = useState(review.written);
  const [focused, setFocused] = useState(false);
  const id = useId();
  const saveable = bodyOf(text) !== undefined;

  function save(): void {
    review.onSave(text);
    onLeave?.();
  }

  function cancel(): void {
    review.onCancel();
    onLeave?.();
  }

  useKeys(id, (event) => {
    if (editorKey(event) !== "save") {
      return false;
    }

    if (saveable) {
      save();
    }

    return true;
  });

  // Kept from the review the comment may be edited in, which closes once Escape is released.
  useKeyUp(id, (event) => {
    if (editorKeyUp(event) === "cancel") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  });

  return (
    <View nativeID={id} style={[styles.box, focused && styles.focused]}>
      <RangeLabel target={target} theme={theme} />
      <TextInput
        ref={inputRef}
        accessibilityLabel="Review comment"
        placeholder="Leave a comment"
        placeholderTextColor={theme.colors.foregroundMuted}
        multiline
        autoFocus
        value={text}
        onChangeText={(changed) => {
          setText(changed);
          review.onWrite(changed);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        style={styles.input}
      />
      <View style={styles.buttons}>
        <TextButton
          label="Cancel"
          accessibilityLabel="Cancel review comment"
          onPress={cancel}
          look="plain"
          disabled={false}
          theme={theme}
        />
        <TextButton
          label="Comment"
          accessibilityLabel="Save review comment"
          look="primary"
          disabled={!saveable}
          onPress={save}
          theme={theme}
        />
      </View>
    </View>
  );
}

interface EditedCommentProps {
  comment: number;
  editing: Editing;
  review: Review;
  theme: PluginTheme;
}

// Where the comment with the ID is edited, under its line, which keys that move focus to it move
// focus into. Focus goes back to the comment from an edit its key started.
function EditedComment({ comment, editing, review, theme }: EditedCommentProps): ReactElement {
  const input = useRef<NativeTextInput>(null);
  const focus = useContext(KeyboardFocusContext);

  useLayoutEffect(
    () =>
      focus.addComment(comment, {
        focus: () => {
          input.current?.focus();
        },
      }),
    [focus, comment],
  );

  return (
    <CommentEditor
      review={review}
      target={editing.target}
      onLeave={() => {
        if (editing.keyed === true) {
          focus.backToComment(comment);
        }
      }}
      inputRef={input}
      theme={theme}
    />
  );
}

interface ThreadCommentProps {
  comment: ReviewComment;
  // The comment being written on its line, if any, which may be an edit of it.
  editing: Editing | undefined;
  review: Review;
  // Moves focus back to the lines the comment's on.
  onLines: ((comment: CommentTarget) => void) | undefined;
  theme: PluginTheme;
}

// The comment, or where it's edited, while it is.
function ThreadComment({ comment, editing, onLines, ...shown }: ThreadCommentProps): ReactElement {
  return editing?.id === comment.id ? (
    <EditedComment
      comment={comment.id}
      editing={editing}
      review={shown.review}
      theme={shown.theme}
    />
  ) : (
    <PendingComment comment={comment} onLines={onLines} {...shown} />
  );
}

interface NewCommentProps extends Omit<CommentEditorProps, "target" | "onLeave"> {
  editing: Editing | undefined;
  // Moves focus back to the lines the comment's on.
  onLines: ((comment: CommentTarget) => void) | undefined;
}

// Where a new comment is written on the line, while one is. Focus goes back to its lines from one
// their key started.
function NewComment({ editing, onLines, ...shown }: NewCommentProps): ReactElement | null {
  return editing === undefined || editing.id !== undefined ? null : (
    <CommentEditor
      target={editing.target}
      onLeave={() => {
        if (editing.keyed === true) {
          onLines?.(editing.target);
        }
      }}
      {...shown}
    />
  );
}

interface CommentThreadProps {
  // Undefined under a line that has none.
  thread: Thread | undefined;
  // Moves focus back to the lines a comment's on.
  onLines: ((comment: CommentTarget) => void) | undefined;
  // How far from the left of the line its text starts.
  indent: number;
  theme: PluginTheme;
}

interface ShownThreadProps extends CommentThreadProps {
  thread: Thread;
  review: Review;
}

// The comments, and a new one being written. Pressing the pointer in them, or a right click, is
// theirs, rather than the lines'.
function ShownThread({ thread, onLines, review, indent, theme }: ShownThreadProps): ReactElement {
  const styles = useCommentStyles(theme);
  const id = useId();
  const shown = { review, onLines, theme };

  usePageMenu(id);

  return (
    <View nativeID={id} dataSet={commentsMark} style={[styles.thread, { paddingLeft: indent }]}>
      {thread.comments.map((comment) => (
        <ThreadComment key={comment.id} comment={comment} editing={thread.editing} {...shown} />
      ))}
      <NewComment editing={thread.editing} onLines={onLines} review={review} theme={theme} />
    </View>
  );
}

// Under a line, the comments pending on it, in the order they were made, with the one being edited
// in its place, and after them a new one being written.
export function CommentThread({ thread, ...shown }: CommentThreadProps): ReactElement | null {
  const review = useContext(ReviewContext);

  return review === undefined || thread === undefined ? null : (
    <ShownThread thread={thread} review={review} {...shown} />
  );
}
