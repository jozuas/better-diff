import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import type { Reply } from "../shared/replies";
import { deleteReply } from "./actions";
import { Hoverable } from "./hoverable";
import type { ItemKeys } from "./list-focus";
import { ListedPending } from "./listed-pending";
import { useListedStyles } from "./listed-styles";
import { visitMark } from "./marked";
import type { PullMoving } from "./pull-moving";
import type { Questions } from "./questions";
import { replyKey } from "./replying";
import type { Replies } from "./replying";

interface ListedReplyProps extends Pick<ItemKeys, "order"> {
  reply: Reply;
  // Shows it in its diff, where one can.
  onShowReply: (() => void) | undefined;
  replies: Replies;
  questions: Questions;
  moving: PullMoving;
  theme: PluginTheme;
}

// A reply pending, under its thread.
export function ListedReply({
  reply,
  onShowReply,
  order,
  replies,
  questions,
  moving,
  theme,
}: ListedReplyProps): ReactElement {
  const styles = useListedStyles(theme);

  return (
    <View dataSet={visitMark(replyKey(reply.id))}>
      <ListedPending
        place={replyKey(reply.id)}
        label="Pending reply"
        edit="Edit reply"
        face={deleteReply}
        order={order}
        focus={{ ...moving.focus, to: moving.to }}
        questions={questions}
        onShow={onShowReply}
        onEdit={() => {
          replies.onEdit(reply, "list");
        }}
        onDelete={() => {
          replies.onDelete(reply.id);
        }}
        onDiscard={undefined}
        theme={theme}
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
              <Text style={styles.pending}>Pending</Text>
              <Text numberOfLines={3} style={styles.body}>
                {reply.body}
              </Text>
            </View>
          )}
        </Hoverable>
      </ListedPending>
    </View>
  );
}
