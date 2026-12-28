import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";

import { IconButton } from "./icon-button";
import { chordOf } from "./keymap";
import { nameTip, shortcutText } from "./shortcuts";
import { onMac } from "./web";

interface SendButtonProps {
  // Where the comment is, as its key works there.
  place: "comment" | "reviewItem";
  onSend: (() => void) | undefined;
  theme: PluginTheme;
}

// Asks which agent to send the comment to, by itself, where it goes to one so.
export function SendButton({ place, onSend, theme }: SendButtonProps): ReactElement | null {
  return onSend === undefined ? null : (
    <IconButton
      label="Send review comment to agent"
      icon="Send"
      shortcut={nameTip("Send to agent", shortcutText(chordOf(place, "send", onMac()), onMac()))}
      onPress={onSend}
      theme={theme}
    />
  );
}
