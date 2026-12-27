import type { ReactElement } from "react";

import { IconButton } from "./icon-button";
import { chordOf } from "./keymap";
import { nameTip, shortcutText } from "./shortcuts";
import { ThreadLink } from "./thread-link";
import { resolveIcon, resolveLabel } from "./thread-said";
import type { ThreadProps } from "./thread-start";
import { onMac } from "./web";

interface ListedButtonsProps extends Pick<ThreadProps, "listed" | "theme"> {
  // The ID of what the link to the thread is in.
  link: string;
  onReply: () => void;
  onResolve: () => void;
  onSend: () => void;
}

// What replies to a thread, and what resolves it, or unresolves it, where GitHub lets the viewer,
// what sends it to an agent, and a link to it there.
export function ListedButtons({
  listed: { thread },
  link,
  onReply,
  onResolve,
  onSend,
  theme,
}: ListedButtonsProps): ReactElement {
  return (
    <>
      {thread.canReply ? (
        <IconButton
          label="Reply to thread"
          icon="Reply"
          shortcut={nameTip(
            "Reply",
            shortcutText(chordOf("threadItem", "reply", onMac()), onMac()),
          )}
          onPress={onReply}
          theme={theme}
        />
      ) : null}
      {thread.canResolve ? (
        <IconButton
          label={`${resolveLabel(thread)} thread`}
          icon={resolveIcon(thread)}
          shortcut={nameTip(
            resolveLabel(thread),
            shortcutText(chordOf("threadItem", "resolve", onMac()), onMac()),
          )}
          onPress={onResolve}
          theme={theme}
        />
      ) : null}
      <IconButton
        label="Send to agent"
        icon="Send"
        shortcut={nameTip(
          "Send to agent",
          shortcutText(chordOf("threadItem", "send", onMac()), onMac()),
        )}
        onPress={onSend}
        theme={theme}
      />
      <ThreadLink id={link} thread={thread} bare theme={theme} />
    </>
  );
}
