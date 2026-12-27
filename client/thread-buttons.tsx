import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext } from "react";
import { Text, View } from "react-native";

import type { PullThread } from "../shared/pull-threads";
import { useCommentStyles } from "./comment-styles";
import { chordOf } from "./keymap";
import { PullReadContext } from "./pull-context";
import { HandedTo, SendThread } from "./send-buttons";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { isLockedTo, resolveLabel } from "./thread-said";
import { onMac } from "./web";

export interface ThreadButtonsProps {
  thread: PullThread;
  // Whether a new reply can be started.
  canReply: boolean;
  onReply: () => void;
  onResolve: () => void;
  onSend: () => void;
  // The ID of what's said of the agent it was sent to.
  sentTo: string;
  theme: PluginTheme;
}

// Why there's nothing to reply to the thread with, where that's for the pull request's conversation being
// locked.
function Locked({
  thread,
  theme,
}: Pick<ThreadButtonsProps, "thread" | "theme">): ReactElement | null {
  const styles = useCommentStyles(theme);
  const { read } = useContext(PullReadContext);

  return isLockedTo(thread, read) ? <Text style={styles.muted}>Conversation locked</Text> : null;
}

// What replies to the thread, and what resolves it, or unresolves it, where GitHub lets the viewer,
// and what sends it to an agent, and apart from those, what's said of it: which agent it was sent to, and
// why it can't be replied to, where that's to be said.
export function ThreadButtons({
  thread,
  canReply,
  onReply,
  onResolve,
  onSend,
  sentTo,
  theme,
}: ThreadButtonsProps): ReactElement {
  const styles = useCommentStyles(theme);
  const resolve = resolveLabel(thread);

  return (
    <View style={styles.actions}>
      {canReply ? (
        <TextButton
          label="Reply"
          accessibilityLabel="Reply to thread"
          look="bare"
          disabled={false}
          onPress={onReply}
          shortcut={shortcutText(chordOf("thread", "reply", onMac()), onMac())}
          theme={theme}
        />
      ) : null}
      {thread.canResolve ? (
        <TextButton
          label={resolve}
          accessibilityLabel={`${resolve} thread`}
          look="quiet"
          disabled={false}
          onPress={onResolve}
          shortcut={shortcutText(chordOf("thread", "resolve", onMac()), onMac())}
          theme={theme}
        />
      ) : null}
      <SendThread onSend={onSend} theme={theme} />
      <View style={styles.besideActions}>
        <Locked thread={thread} theme={theme} />
        <HandedTo id={sentTo} thread={thread} theme={theme} />
      </View>
    </View>
  );
}
