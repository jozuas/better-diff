import type { PluginTheme } from "@getpaseo/plugin";
import { useContext } from "react";
import type { ReactElement, ReactNode } from "react";
import { Text, View } from "react-native";

import type { Reply } from "../shared/replies";
import { deleteReply, editFace } from "./actions";
import { Hoverable } from "./hoverable";
import type { ItemKeys, ListFocus } from "./list-focus";
import { ListedPending } from "./listed-pending";
import { useListedStyles } from "./listed-styles";
import { visitMark } from "./marked";
import { EditedReply } from "./pending-replies";
import { replyDescribed } from "./pending-said";
import { PullThreadsContext } from "./pull-context";
import type { Questions } from "./questions";
import { replyKey, writtenThere } from "./replying";
import type { Replies } from "./replying";
import type { Note } from "./review-text";
import { startOf } from "./thread-said";
import { pendingMark } from "./unfinished";
import { UnfinishedMark } from "./unfinished-mark";

interface PendingReplyProps extends Pick<ItemKeys, "order" | "onDiscard"> {
  reply: Reply;
  // Where it's listed, and edited: by its thread's row in the sidebar, or in the review.
  where: "list" | "review";
  // Shows it in its diff, where one can.
  onShowReply: (() => void) | undefined;
  focus: ListFocus;
  // Moves focus on from it as it goes, where that isn't to what takes its place.
  onGone?: () => void;
  replies: Replies;
  questions: Questions;
  // What's over what it says.
  children: ReactNode;
  theme: PluginTheme;
}

interface ReplyNoteProps {
  note: Note | undefined;
  theme: PluginTheme;
}

// What there is to say of the thread a reply's to resolve, if it's to.
function ReplyNote({ note, theme }: ReplyNoteProps): ReactElement | null {
  const styles = useListedStyles(theme);

  return note === undefined ? null : (
    <Text style={note.isWarning ? styles.note : styles.quiet}>{note.said}</Text>
  );
}

// A reply pending, what it says as text, which shows it in its diff, where one can.
function ReplyRow({
  reply,
  where,
  onShowReply,
  replies,
  children,
  theme,
  ...listed
}: PendingReplyProps): ReactElement {
  const styles = useListedStyles(theme);
  const threads = useContext(PullThreadsContext);
  const note = replies.noteOf(reply);

  return (
    <ListedPending
      place={replyKey(reply.id)}
      where={where}
      label={`${pendingMark(reply)} reply`}
      described={replyDescribed(threads, reply.thread, { body: reply.body, note: note?.said })}
      first={editFace("Edit reply")}
      face={deleteReply}
      onShow={onShowReply}
      onFirst={() => {
        replies.onEdit(reply, where);
      }}
      onDelete={() => {
        replies.onDelete(reply.id);
      }}
      theme={theme}
      {...listed}
    >
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel="Show reply"
        disabled={onShowReply === undefined}
        style={styles.link}
        onPress={onShowReply}
      >
        {({ hovered }) => (
          <View style={[styles.content, hovered && styles.hovered]}>
            {children}
            <Text numberOfLines={3} style={styles.body}>
              {startOf(reply.body)}
            </Text>
            {where === "review" ? <UnfinishedMark pending={reply} theme={theme} /> : null}
            <ReplyNote note={note} theme={theme} />
          </View>
        )}
      </Hoverable>
    </ListedPending>
  );
}

// A reply pending, or where it's edited, while it is there.
export function PendingReply(props: PendingReplyProps): ReactElement {
  const { reply, where, focus, replies, theme } = props;
  const styles = useListedStyles(theme);
  const replying = writtenThere(replies.replying, reply.thread, where);

  return (
    <View dataSet={visitMark(replyKey(reply.id))}>
      {replying?.id === reply.id ? (
        <View style={styles.editor}>
          <EditedReply
            reply={reply}
            replying={replying}
            replies={replies}
            focus={focus}
            theme={theme}
          />
        </View>
      ) : (
        <ReplyRow {...props} />
      )}
    </View>
  );
}
