import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useId, useRef } from "react";
import { Text, View } from "react-native";

import type { IconFace } from "./actions";
import { Description } from "./announcements";
import { useCommentStyles } from "./comment-styles";
import { CommentText } from "./comment-text";
import { rangeLabel } from "./comments";
import type { CommentTarget } from "./comments";
import { DeleteButton } from "./delete-button";
import type { CommentKey } from "./focus-into";
import { IconButton } from "./icon-button";
import { hintsIn } from "./key-hints";
import { chordOf } from "./keymap";
import type { LinesOn } from "./marked-lines";
import { deleteButton } from "./questions";
import type { Review } from "./review-context";
import { commentCommand } from "./review-keys";
import type { Note } from "./review-text";
import { nameTip, shortcutText } from "./shortcuts";
import { UnderLineBox } from "./under-line-box";
import { onMac } from "./web";

interface RangeLabelProps {
  // Undefined for what has no lines of its own, as a reply hasn't.
  target: CommentTarget | undefined;
  theme: PluginTheme;
}

// Which lines a comment on several is on, as Linear says it, and nothing for one on one line.
export function RangeLabel({ target, theme }: RangeLabelProps): ReactElement | null {
  const styles = useCommentStyles(theme);
  const label = target === undefined ? undefined : rangeLabel(target);

  return label === undefined ? null : (
    <Text selectable={false} style={styles.range}>
      {label}
    </Text>
  );
}

// Asks which agent to send the comment to, by itself, where it goes to one so.
function SendButton({
  onSend,
  theme,
}: Pick<PendingCardProps, "onSend" | "theme">): ReactElement | null {
  return onSend === undefined ? null : (
    <IconButton
      label="Send review comment to agent"
      icon="Send"
      shortcut={nameTip(
        "Send to agent",
        shortcutText(chordOf("comment", "send", onMac()), onMac()),
      )}
      onPress={onSend}
      theme={theme}
    />
  );
}

interface PendingCardProps {
  // What it takes focus as, and is shown as.
  shown: CommentKey;
  // Whether it's finished, as it's marked, and what it is.
  mark: string;
  kind: "review comment" | "reply";
  // The lines it's on, where it has lines of its own, as a reply hasn't.
  target?: CommentTarget;
  on?: LinesOn | undefined;
  // That its lines have changed since, where they have.
  changed?: ReactNode;
  body: string;
  // What's said of it after what it's called.
  described: string | undefined;
  // What there is to say of what comes of it, if anything.
  note: Note | undefined;
  // What the button that deletes it is called.
  face: IconFace;
  review: Pick<Review, "questions" | "onStep" | "onVisit" | "revealing">;
  onLines: () => void;
  // Edits it, with its key or its button.
  onEdit: () => void;
  onDelete: () => void;
  // Asks which agent to send it to, by itself, where it goes to one so.
  onSend?: (() => void) | undefined;
  // Moves focus on from it, as its key deletes it, or its button.
  onDeleted: (keyed: boolean) => void;
  // Moves focus on from it once it's gone otherwise, as once it's posted.
  onGone: () => void;
  theme: PluginTheme;
}

// What's not yet sent, a comment or a reply, marked as pending, or unfinished, with buttons that edit it, and delete
// it once confirmed. With focus on it, keys do as they do, and move focus to the comments after it and
// before it, and back to its lines.
export function PendingCard({
  shown,
  mark,
  kind,
  target,
  on,
  changed,
  body,
  described,
  note,
  face,
  review,
  onLines,
  onEdit,
  onDelete,
  onSend,
  onDeleted,
  onGone,
  theme,
}: PendingCardProps): ReactElement {
  const styles = useCommentStyles(theme);
  const box = useRef<View>(null);
  const button = deleteButton("line", shown);
  const description = useId();

  return (
    <UnderLineBox
      shown={shown}
      label={`${mark} ${kind}`}
      describedBy={description}
      box={box}
      visits={review}
      on={on}
      place="comment"
      onCommand={(command, own) =>
        commentCommand(command, own, {
          onStep: review.onStep,
          onLines,
          onEdit,
          onDelete: () => {
            review.questions.ask(button, () => {
              onDeleted(true);
              onDelete();
            });
          },
          onSend,
        })
      }
      onGone={onGone}
      hints={(file) => hintsIn.comment({ button, sends: onSend !== undefined, ...file }, onMac())}
      theme={theme}
    >
      <Description id={description}>{described}</Description>
      <View style={[styles.header, styles.asking]}>
        <View style={styles.marks}>
          <RangeLabel target={target} theme={theme} />
          <Text selectable={false} style={styles.pending}>
            {mark}
          </Text>
        </View>
        <SendButton onSend={onSend} theme={theme} />
        <IconButton
          label={`Edit ${kind}`}
          icon="Pencil"
          shortcut={nameTip("Edit", shortcutText(chordOf("comment", "edit", onMac()), onMac()))}
          onPress={onEdit}
          theme={theme}
        />
        <DeleteButton
          button={button}
          face={face}
          shortcut={nameTip("Delete", shortcutText(chordOf("comment", "delete", onMac()), onMac()))}
          onDelete={() => {
            onDeleted(false);
            onDelete();
          }}
          questions={review.questions}
          theme={theme}
        />
      </View>
      {changed}
      <CommentText id={String(shown)} theme={theme}>
        {body}
      </CommentText>
      {note === undefined ? null : (
        <Text style={note.isWarning ? styles.warning : styles.note}>{note.said}</Text>
      )}
    </UnderLineBox>
  );
}
