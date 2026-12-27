import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useLayoutEffect, useRef } from "react";
import { Text, View } from "react-native";

import type { CommentPlace } from "../shared/posting";
import { isUnfinished } from "../shared/unfinished";
import { deleteComment, editFace } from "./actions";
import { CommentEditor } from "./comment-editor";
import type { DraftInput } from "./comment-editor";
import { editedIn } from "./comments";
import type { ReviewComment } from "./comments";
import { Hoverable } from "./hoverable";
import { LinesChanged } from "./lines-changed";
import type { ListFocus, ListPlace } from "./list-focus";
import { ListedPending } from "./listed-pending";
import { paseoMonospace, useListedStyles } from "./listed-styles";
import type { ListedStyles } from "./listed-styles";
import { commentDescribed, listedDescribed } from "./pending-said";
import { plainText } from "./plain-text";
import { quotesAll } from "./quoted-lines";
import { ReviewContext } from "./review-context";
import type { Review } from "./review-context";
import {
  fileOf,
  isOnRemoved,
  lineLabel,
  lineNote,
  lineTag,
  linkLabel,
  notesOn,
} from "./review-list";
import type { ListedComment, ListedFile, ShownFile } from "./review-list";
import { pendingMark } from "./unfinished";
import { UnfinishedMark } from "./unfinished-mark";
import { unsavedId } from "./unsaved";
import { UnsavedRow } from "./unsaved-row";
import type { GoingOn } from "./unsaved-row";

interface Showing {
  // Opens the file's diff, and shows the comment in it, and whether it can open it.
  onShow: (comment: ReviewComment, file: ShownFile) => void;
  canShow: (file: ShownFile) => boolean;
}

interface CommentLinkProps extends Showing {
  listed: ListedComment;
  // Where each comment goes on the branch's pull request, by its id, as far as it's known, and whether
  // that matters less than what else there is to do with them, as on the viewer's own.
  places: ReadonlyMap<number, CommentPlace> | undefined;
  isQuiet: boolean;
  // How wide the column of the lines' numbers is.
  numbers: number;
  styles: ListedStyles;
}

// A comment's line, or what's said of it.
function LineNote({ listed, styles }: Pick<CommentLinkProps, "listed" | "styles">): ReactElement {
  const { note, isText } = lineNote(listed);

  return (
    <Text numberOfLines={1} style={isText ? styles.code : styles.start}>
      {note}
    </Text>
  );
}

// What there is to say after a comment's line, if anything.
function LineTag({
  listed,
  styles,
}: Pick<CommentLinkProps, "listed" | "styles">): ReactElement | null {
  const tag = lineTag(listed);

  return tag === undefined ? null : <Text style={styles.quiet}>{tag}</Text>;
}

type NotesProps = Pick<CommentLinkProps, "listed" | "isQuiet" | "styles"> & {
  at: CommentPlace | undefined;
};

// What there is to say of a comment's lines, and of where it goes on the pull request, if anything.
function Notes({ listed, at, isQuiet, styles }: NotesProps): ReactElement | null {
  const notes = notesOn(listed, at, isQuiet);

  return notes === undefined ? null : (
    <Text style={notes.isQuiet ? styles.quiet : styles.note}>{notes.said}</Text>
  );
}

// The comment's line, its number, marked as removed or added, and its text, or what's said of it, and
// what else has it, and what the comment says, as text.
function CommentSaid({
  listed,
  numbers,
  styles,
}: Pick<CommentLinkProps, "listed" | "numbers" | "styles">): ReactElement {
  return (
    <>
      <View dataSet={paseoMonospace} style={styles.line}>
        <Text style={[styles.number, { minWidth: numbers }]}>{lineLabel(listed)}</Text>
        <LineNote listed={listed} styles={styles} />
        <LineTag listed={listed} styles={styles} />
      </View>
      <Text numberOfLines={3} style={styles.body}>
        {plainText(listed.comment.body)}
      </Text>
    </>
  );
}

// The same, which shows the comment in the diff that has its line where it can, and what there is to say
// of where it goes on the pull request.
function CommentLink({
  listed,
  places,
  isQuiet,
  numbers,
  onShow,
  canShow,
  styles,
  theme,
}: CommentLinkProps & { theme: PluginTheme }): ReactElement {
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
          <CommentSaid listed={listed} numbers={numbers} styles={styles} />
          <UnfinishedMark pending={comment} theme={theme} />
          <Notes listed={listed} at={places?.get(comment.id)} isQuiet={isQuiet} styles={styles} />
        </View>
      )}
    </Hoverable>
  );
}

interface Listing extends GoingOn {
  // The places in the review after its message, in their order, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  // Discards the review, once confirmed.
  onDiscard: () => void;
}

interface ReviewedCommentProps extends CommentLinkProps, Listing {
  review: Review;
  theme: PluginTheme;
}

// Where a comment is edited, there in the list. Focus goes back to it once it's saved or left.
function ListedEditor({
  listed,
  review,
  focus,
  styles,
  theme,
}: ReviewedCommentProps): ReactElement {
  const { comment, target } = listed;
  const input = useRef<DraftInput>(null);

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
        described={commentDescribed(target, { isRemoved: isOnRemoved(listed) })}
        changed={<LinesChanged change={review.changes.written} quotes={quotesAll} theme={theme} />}
        kept={review.editing?.said}
        isUnfinished={isUnfinished(comment)}
        onLeave={() => {
          focus.backTo(comment.id);
        }}
        inputRef={input}
        theme={theme}
      />
    </View>
  );
}

// A comment pending, with keys and buttons that edit it, there in the list, and delete it.
function ListedRow({
  listed,
  review,
  styles,
  theme,
  ...props
}: ReviewedCommentProps): ReactElement {
  const { comment } = listed;
  const { order, focus, onDiscard, onShow, canShow } = props;
  const file = fileOf(listed);

  return (
    <ListedPending
      place={comment.id}
      where="review"
      label={`${pendingMark(comment)} review comment`}
      described={listedDescribed(listed, props.places, props.isQuiet)}
      first={editFace("Edit review comment")}
      face={deleteComment}
      order={order}
      focus={focus}
      questions={review.questions}
      onShow={
        file !== undefined && canShow(file)
          ? () => {
              onShow(comment, file);
            }
          : undefined
      }
      onFirst={() => {
        review.onEdit(comment, "list");
      }}
      onDelete={() => {
        review.onDelete(comment.id);
      }}
      onDiscard={onDiscard}
      theme={theme}
    >
      <CommentLink
        listed={listed}
        places={props.places}
        isQuiet={props.isQuiet}
        numbers={props.numbers}
        onShow={onShow}
        canShow={canShow}
        styles={styles}
        theme={theme}
      />
    </ListedPending>
  );
}

// A comment pending, or where it's edited, while it is, or the one being written.
function ReviewedComment(props: ReviewedCommentProps): ReactElement {
  const { listed, review, places, isQuiet } = props;

  if (listed.comment.id === unsavedId) {
    return (
      <UnsavedRow described={listedDescribed(listed, places, isQuiet)} {...props}>
        <CommentSaid {...props} />
      </UnsavedRow>
    );
  }

  return editedIn(review.editing, listed.comment.id, "list") ? (
    <ListedEditor {...props} />
  ) : (
    <ListedRow {...props} />
  );
}

interface ReviewFilesProps extends Omit<CommentLinkProps, "listed" | "styles">, Listing {
  files: readonly ListedFile[];
  theme: PluginTheme;
}

// The comments pending, under the file each is on.
export function ReviewFiles({ files, theme, ...showing }: ReviewFilesProps): ReactElement | null {
  const review = useContext(ReviewContext);
  const styles = useListedStyles(theme);

  return review === undefined ? null : (
    <>
      {files.map(({ path, comments }) => (
        <View key={path} role="list" accessibilityLabel={path} style={styles.file}>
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
