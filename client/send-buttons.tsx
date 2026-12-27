import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { PullThread } from "../shared/pull-threads";
import { Ago } from "./ago-label";
import { FontSizesContext } from "./fonts";
import { isStuck, sendAllLook } from "./handed";
import type { HandedNote } from "./handed";
import { IconButton } from "./icon-button";
import { chordOf } from "./keymap";
import { SendsThreadsContext } from "./send-context";
import { nameTip, shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { onMac } from "./web";

interface SendButtonProps {
  onSend: () => void;
  theme: PluginTheme;
}

// Sends the thread it's in to an agent.
export function SendThread({ onSend, theme }: SendButtonProps): ReactElement {
  return (
    <TextButton
      label="Send to agent"
      accessibilityLabel="Send to agent"
      look="quiet"
      disabled={false}
      onPress={onSend}
      shortcut={shortcutText(chordOf("thread", "send", onMac()), onMac())}
      theme={theme}
    />
  );
}

// The same as an icon, among those of the thread's row in the sidebar.
export function SendListedThread({ onSend, theme }: SendButtonProps): ReactElement {
  return (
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
  );
}

interface SendUnresolvedProps extends Pick<SendButtonProps, "theme"> {
  // Whether the pull request's the viewer's own.
  isOwn: boolean;
}

// Sends the pull request's threads that aren't resolved to an agent, but for those one has, over the
// list of them, while there's one.
export function SendUnresolved({ isOwn, theme }: SendUnresolvedProps): ReactElement | null {
  const { all, onSendAll } = useContext(SendsThreadsContext);

  return all.threads.length === 0 ? null : (
    <TextButton
      label={all.label}
      accessibilityLabel={all.label}
      look={sendAllLook(all, isOwn)}
      disabled={false}
      onPress={onSendAll}
      shortcut={shortcutText(chordOf("panel", "sendThreads", onMac()), onMac())}
      theme={theme}
    />
  );
}

function useNoteStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        note: { flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 4 },
        text: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        says: { flexDirection: "row", flexShrink: 1, minWidth: 0 },
        title: { flexShrink: 1 },
        around: { flexShrink: 0 },
        warning: { color: theme.colors.statusWarning },
      }),
    [theme, fonts],
  );
}

interface NoteProps {
  id: string;
  note: HandedNote;
  theme: PluginTheme;
}

function Note({ id, note, theme }: NoteProps): ReactElement {
  const styles = useNoteStyles(theme);
  const { says, since } = note;
  const text = [styles.text, isStuck(note) && styles.warning];

  return (
    <View nativeID={id} style={styles.note}>
      <View style={styles.says}>
        <Text style={[text, styles.around]}>{says.before}</Text>
        <Text numberOfLines={1} style={[text, styles.title]}>
          {says.title}
        </Text>
        <Text style={[text, styles.around]}>{says.after}</Text>
      </View>
      {since === undefined ? null : (
        <>
          <Text style={styles.text}>·</Text>
          <View>
            <Ago since={since} theme={theme} />
          </View>
        </>
      )}
    </View>
  );
}

interface HandedToProps {
  // Its ID, which what the thread's in is described by.
  id: string;
  thread: Pick<PullThread, "id">;
  theme: PluginTheme;
}

// Which agent the thread was last sent to, how far it's got with it, and since when, while there's
// something to say of that.
export function HandedTo({ id, thread, theme }: HandedToProps): ReactElement | null {
  const note = useContext(SendsThreadsContext).notes.get(thread.id);

  return note === undefined ? null : <Note id={id} note={note} theme={theme} />;
}
