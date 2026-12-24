import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { TextInput as NativeTextInput } from "react-native";

import { CommentEditor } from "./comment-thread";
import { editedIn } from "./comments";
import type { ReviewComment } from "./comments";
import { DeleteComment } from "./delete-comment";
import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { IconButton } from "./icon-button";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useBarFocus, useCommands } from "./keyboard";
import { chordOf } from "./keymap";
import { afterDeleted, itemCommand } from "./list-focus";
import type { ListFocus } from "./list-focus";
import type { CommentedFile } from "./numbering";
import { deleteButton } from "./questions";
import { ReviewContext } from "./review-context";
import type { Review } from "./review-context";
import { fileOf, lineLabel, lineNote, linkLabel } from "./review-list";
import type { ListedComment, ListedFile } from "./review-list";
import { shortcutText } from "./shortcuts";
import { onMac, useInsetFocusRing } from "./web";

// Paseo sets its UI font on everything in the app but what's marked data-pmono.
const paseoMonospace = { pmono: "" };

const monospace =
  "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        file: { paddingVertical: 4 },
        path: {
          paddingHorizontal: 12,
          paddingVertical: 4,
          fontSize: fonts.small,
          fontWeight: "600",
          color: theme.colors.foreground,
        },
        row: { flexDirection: "row", alignItems: "flex-start", gap: 2, paddingRight: 8 },
        link: { flex: 1, borderRadius: 4, overflow: "hidden" },
        content: { gap: 2, paddingLeft: 12, paddingRight: 4, paddingVertical: 4 },
        hovered: { backgroundColor: theme.colors.surface2 },
        line: { flexDirection: "row", gap: 8 },
        number: {
          minWidth: fonts.number - 8,
          fontFamily: monospace,
          fontSize: fonts.code,
          color: theme.colors.foregroundMuted,
        },
        code: {
          flex: 1,
          fontFamily: monospace,
          fontSize: fonts.code,
          color: theme.colors.foregroundMuted,
        },
        body: { fontSize: fonts.commentText, color: theme.colors.foreground },
        editor: { paddingHorizontal: 8, paddingVertical: 4 },
      }),
    [theme, fonts],
  );
}

type Styles = ReturnType<typeof useStyles>;

interface Showing {
  // Opens the file's diff, and shows the comment in it, and whether it can open it.
  onShow: (comment: ReviewComment, file: CommentedFile) => void;
  canShow: (file: CommentedFile) => boolean;
}

interface CommentLinkProps extends Showing {
  listed: ListedComment;
  styles: Styles;
}

// The comment's line, its number, marked as removed or added, and as staged or committed, and its
// text, or what's said of it, and what the comment says, which shows the comment in the diff that
// has its line where it can.
function CommentLink({ listed, onShow, canShow, styles }: CommentLinkProps): ReactElement {
  const { comment } = listed;
  const file = fileOf(listed);

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={linkLabel(listed)}
      disabled={file === undefined || !canShow(file)}
      style={styles.link}
      onPress={() => {
        if (file !== undefined) {
          onShow(comment, file);
        }
      }}
    >
      {({ hovered }) => (
        <View style={[styles.content, hovered && styles.hovered]}>
          <View dataSet={paseoMonospace} style={styles.line}>
            <Text style={styles.number}>{lineLabel(listed)}</Text>
            <Text numberOfLines={1} style={styles.code}>
              {lineNote(listed.placed)}
            </Text>
          </View>
          <Text numberOfLines={3} style={styles.body}>
            {comment.body}
          </Text>
        </View>
      )}
    </Hoverable>
  );
}

interface Listing {
  // The IDs of the comments listed, in their order, and what moves focus among them.
  order: readonly number[];
  focus: ListFocus;
  // Discards the review, once confirmed.
  onDiscard: () => void;
}

interface ReviewedCommentProps extends Showing, Listing {
  listed: ListedComment;
  review: Review;
  styles: Styles;
  theme: PluginTheme;
}

// Where a comment is edited, there in the list. Focus goes back to it from an edit its key started.
function ListedEditor({
  listed: { comment, target },
  review,
  focus,
  styles,
  theme,
}: ReviewedCommentProps): ReactElement {
  const input = useRef<NativeTextInput>(null);

  useLayoutEffect(
    () =>
      focus.add(comment.id, {
        focus: () => {
          input.current?.focus();
        },
      }),
    [focus, comment.id],
  );

  return (
    <View style={styles.editor}>
      <CommentEditor
        review={review}
        target={target}
        onLeave={() => {
          if (review.editing?.keyed === true) {
            focus.backTo(comment.id);
          }
        }}
        inputRef={input}
        theme={theme}
      />
    </View>
  );
}

// A comment pending, with buttons that edit it, there in the list, and delete it once confirmed. With
// focus on it, keys do as they do, show it in its diff, discard the review, and move focus to the
// comments after it and before it, and as they delete it, on to the one that takes its place.
function ListedRow({
  listed,
  review,
  order,
  focus,
  onDiscard,
  styles,
  theme,
  ...showing
}: ReviewedCommentProps): ReactElement {
  const { comment } = listed;
  const id = useId();
  const element = useRef<View>(null);
  const { focused, handlers } = useBarFocus();
  const file = fileOf(listed);

  useLayoutEffect(
    () =>
      focus.add(comment.id, {
        focus: () => {
          element.current?.focus();
        },
      }),
    [focus, comment.id],
  );

  useInsetFocusRing(id);
  useCommands(id, "reviewItem", (command, own) =>
    itemCommand(command, own, {
      comment: comment.id,
      order,
      focus,
      onShow:
        file !== undefined && showing.canShow(file)
          ? () => {
              showing.onShow(comment, file);
            }
          : undefined,
      onEdit: () => {
        review.onEdit(comment, "list", true);
      },
      onDelete: () => {
        review.questions.ask(deleteButton("list", comment.id), () => {
          focus.to(afterDeleted(order, comment.id));
          review.onDelete(comment.id);
        });
      },
      onDiscard,
    }),
  );

  return (
    <View
      ref={element}
      nativeID={id}
      tabIndex={-1}
      role="group"
      accessibilityLabel="Pending review comment"
      style={styles.row}
      {...handlers}
    >
      <Hinted focused={focused} hints={() => hintsIn.reviewItem(onMac())} />
      <CommentLink listed={listed} styles={styles} {...showing} />
      <IconButton
        label="Edit review comment"
        icon="Pencil"
        shortcut={shortcutText(chordOf("reviewItem", "edit", onMac()), onMac())}
        onPress={() => {
          review.onEdit(comment, "list");
        }}
        theme={theme}
      />
      <DeleteComment
        comment={comment.id}
        where="list"
        shortcut={shortcutText(chordOf("reviewItem", "delete", onMac()), onMac())}
        review={review}
        theme={theme}
      />
    </View>
  );
}

// A comment pending, or where it's edited, while it is.
function ReviewedComment(props: ReviewedCommentProps): ReactElement {
  const { listed, review } = props;

  return editedIn(review.editing, listed.comment.id, "list") ? (
    <ListedEditor {...props} />
  ) : (
    <ListedRow {...props} />
  );
}

interface ReviewFilesProps extends Showing, Listing {
  files: readonly ListedFile[];
  theme: PluginTheme;
}

// The comments pending, under the file each is on, those sent as of the branch apart from its others.
export function ReviewFiles({ files, theme, ...showing }: ReviewFilesProps): ReactElement | null {
  const review = useContext(ReviewContext);
  const styles = useStyles(theme);

  return review === undefined ? null : (
    <>
      {files.map(({ path, committed, comments }) => (
        <View
          key={`${String(committed)} ${path}`}
          role="list"
          accessibilityLabel={path}
          style={styles.file}
        >
          <Text style={styles.path}>{path}</Text>
          {comments.map((listed) => (
            <ReviewedComment
              key={listed.comment.id}
              listed={listed}
              review={review}
              styles={styles}
              theme={theme}
              {...showing}
            />
          ))}
        </View>
      ))}
    </>
  );
}
