import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Text } from "react-native";

import type { Reply } from "../shared/replies";
import type { ItemKeys } from "./list-focus";
import { useListedStyles } from "./listed-styles";
import { PendingReply } from "./pending-reply";
import type { PullMoving } from "./pull-moving";
import type { Questions } from "./questions";
import type { Replies } from "./replying";
import { pendingMark } from "./unfinished";

interface ListedReplyProps extends Pick<ItemKeys, "order"> {
  reply: Reply;
  // Shows it in its diff, where one can.
  onShowReply: (() => void) | undefined;
  // Moves focus to its thread, as it goes.
  onGone: () => void;
  replies: Replies;
  questions: Questions;
  moving: PullMoving;
  theme: PluginTheme;
}

// A reply pending, under its thread.
export function ListedReply({
  reply,
  onShowReply,
  onGone,
  order,
  replies,
  questions,
  moving,
  theme,
}: ListedReplyProps): ReactElement {
  const styles = useListedStyles(theme);

  return (
    <PendingReply
      reply={reply}
      where="list"
      onShowReply={onShowReply}
      focus={{ ...moving.focus, to: moving.to }}
      onGone={onGone}
      order={order}
      onDiscard={undefined}
      replies={replies}
      questions={questions}
      theme={theme}
    >
      <Text style={styles.pending}>{pendingMark(reply)}</Text>
    </PendingReply>
  );
}
