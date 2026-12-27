import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { Text, View } from "react-native";

import type { Reply } from "../shared/replies";
import { deleteReply } from "./actions";
import { Hoverable } from "./hoverable";
import type { ItemKeys, ListFocus } from "./list-focus";
import { ListedPending } from "./listed-pending";
import { useListedStyles } from "./listed-styles";
import { visitMark } from "./marked";
import { EditedReply } from "./pending-replies";
import type { Questions } from "./questions";
import { replyKey, writtenThere } from "./replying";
import type { Replies } from "./replying";
import { startOf } from "./thread-said";

interface PendingReplyProps extends Pick<ItemKeys, "order" | "onDiscard"> {
  reply: Reply;
  // Where it's listed, and edited: by its thread's row in the sidebar, or in the review.
  where: "list" | "review";
  // Shows it in its diff, where one can.
  onShowReply: (() => void) | undefined;
  focus: ListFocus;
  replies: Replies;
  questions: Questions;
  // What's over what it says.
  children: ReactNode;
  theme: PluginTheme;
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

  return (
    <ListedPending
      place={replyKey(reply.id)}
      where={where}
      label="Pending reply"
      edit="Edit reply"
      face={deleteReply}
      onShow={onShowReply}
      onEdit={() => {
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
            reply={reply.id}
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
