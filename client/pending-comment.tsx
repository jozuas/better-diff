import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useRef } from "react";
import { Text, View } from "react-native";

import { useCommentStyles } from "./comment-styles";
import type { CommentTarget, ReviewComment } from "./comments";
import { rangeLabel } from "./comments";
import { DeleteComment } from "./delete-comment";
import { KeyboardFocusContext } from "./focus";
import { IconButton } from "./icon-button";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useBarFocus, useCommands } from "./keyboard";
import { chordOf } from "./keymap";
import { deleteButton } from "./questions";
import type { Review } from "./review-context";
import { commentCommand } from "./review-keys";
import { shortcutText } from "./shortcuts";
import { onMac, scrollIntoView } from "./web";

interface RangeLabelProps {
  target: CommentTarget;
  theme: PluginTheme;
}

// Which lines a comment on several is on, as Linear says it, and nothing for one on one line.
export function RangeLabel({ target, theme }: RangeLabelProps): ReactElement | null {
  const styles = useCommentStyles(theme);
  const label = rangeLabel(target);

  return label === undefined ? null : (
    <Text selectable={false} style={styles.range}>
      {label}
    </Text>
  );
}

interface PendingCommentProps {
  comment: ReviewComment;
  review: Review;
  // Moves focus back to the lines the comment's on.
  onLines: ((comment: CommentTarget) => void) | undefined;
  theme: PluginTheme;
}

// Whether the comment, in the element with the id, is one the view's been asked to show, which it
// stands out as: once it's asked, the views it's in scroll to show it.
function useRevealed(element: string, comment: number, review: Review): boolean {
  const asked = review.revealing?.key === comment;

  useLayoutEffect(() => {
    if (asked) {
      scrollIntoView(element);
    }
  }, [asked, element]);

  return asked;
}

// A comment not yet sent, marked as pending, with buttons that edit it, and delete it once
// confirmed. With focus on it, keys do as they do, and move focus to the comments after it and before
// it, and back to its lines, as they do once it's deleted.
export function PendingComment({
  comment,
  review,
  onLines,
  theme,
}: PendingCommentProps): ReactElement {
  const styles = useCommentStyles(theme);
  const id = useId();
  const element = useRef<View>(null);
  const focus = useContext(KeyboardFocusContext);
  const revealed = useRevealed(id, comment.id, review);
  const { focused, handlers } = useBarFocus();

  useLayoutEffect(
    () =>
      focus.addComment(comment.id, {
        focus: () => {
          element.current?.focus();
          scrollIntoView(id);
        },
      }),
    [focus, comment.id, id],
  );

  useCommands(id, "comment", (command, own) =>
    commentCommand(command, own, {
      onStep: review.onStep,
      onLines: () => {
        onLines?.(comment);
      },
      onEdit: () => {
        review.onEdit(comment, "line", true);
      },
      onDelete: () => {
        review.questions.ask(deleteButton("line", comment.id), () => {
          onLines?.(comment);
          review.onDelete(comment.id);
        });
      },
    }),
  );

  return (
    <View
      ref={element}
      nativeID={id}
      tabIndex={-1}
      role="group"
      accessibilityLabel="Pending review comment"
      style={[styles.box, revealed && styles.focused]}
      onFocus={() => {
        handlers.onFocus();
        review.onVisit(comment.id);
      }}
      onBlur={handlers.onBlur}
    >
      <Hinted focused={focused} hints={() => hintsIn.comment(onMac())} />
      <View style={styles.header}>
        <RangeLabel target={comment} theme={theme} />
        <Text selectable={false} style={styles.pending}>
          Pending
        </Text>
        <IconButton
          label="Edit review comment"
          icon="Pencil"
          shortcut={shortcutText(chordOf("comment", "edit", onMac()), onMac())}
          onPress={() => {
            review.onEdit(comment, "line");
          }}
          theme={theme}
        />
        <DeleteComment
          comment={comment.id}
          where="line"
          shortcut={shortcutText(chordOf("comment", "delete", onMac()), onMac())}
          review={review}
          theme={theme}
        />
      </View>
      <Text selectable style={styles.body}>
        {comment.body}
      </Text>
    </View>
  );
}
