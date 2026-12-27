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
import { sentSaid } from "./unsent";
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

// How wide what's between the parts of what's said of a thread's agents is.
const dotWidth = 12;

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        all: { flexShrink: 1, alignItems: "flex-start", gap: 6 },
        sent: { flexShrink: 1, gap: 2 },
        clip: { overflow: "hidden" },
        parts: { flexDirection: "row", flexWrap: "wrap", rowGap: 2, marginLeft: -dotWidth },
        part: { flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 },
        dot: {
          flexShrink: 0,
          width: dotWidth,
          textAlign: "center",
          fontSize: fonts.small,
          color: theme.colors.foregroundMuted,
        },
        why: { fontSize: fonts.small, color: theme.colors.statusDanger },
        text: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        says: { flexDirection: "row", flexShrink: 1, minWidth: 0 },
        title: { flexShrink: 1 },
        around: { flexShrink: 0 },
        warning: { color: theme.colors.statusWarning },
      }),
    [theme, fonts],
  );
}

interface WhyProps {
  // What says why, if there's something to say.
  said: string | undefined;
  theme: PluginTheme;
}

// Why threads couldn't be sent, where that was asked for.
function Why({ said, theme }: WhyProps): ReactElement | null {
  const styles = useStyles(theme);

  return said === undefined ? null : (
    <Text numberOfLines={4} style={styles.why}>
      {said}
    </Text>
  );
}

interface SendUnresolvedProps extends Pick<SendButtonProps, "theme"> {
  // Whether the pull request's the viewer's own.
  isOwn: boolean;
}

// Sends the pull request's threads that aren't resolved to an agent, but for those one has, over the
// list of them, while there's one, over why the last couldn't be sent so.
export function SendUnresolved({ isOwn, theme }: SendUnresolvedProps): ReactElement | null {
  const styles = useStyles(theme);
  const { all, unsent, onSendAll } = useContext(SendsThreadsContext);

  return all.threads.length === 0 ? null : (
    <View style={styles.all}>
      <TextButton
        label={all.label}
        accessibilityLabel={all.label}
        look={sendAllLook(all, isOwn)}
        disabled={false}
        onPress={onSendAll}
        shortcut={shortcutText(chordOf("panel", "sendThreads", onMac()), onMac())}
        theme={theme}
      />
      <Why said={unsent.all} theme={theme} />
    </View>
  );
}

interface AgentProps {
  note: Pick<HandedNote, "standing" | "says">;
  theme: PluginTheme;
}

// An agent, and how far it's got with the thread.
function Agent({ note, theme }: AgentProps): ReactElement {
  const styles = useStyles(theme);
  const { says } = note;
  const text = [styles.text, isStuck(note) && styles.warning];

  return (
    <View style={styles.says}>
      <Text style={[text, styles.around]}>{says.before}</Text>
      <Text numberOfLines={1} style={[text, styles.title]}>
        {says.title}
      </Text>
      <Text style={[text, styles.around]}>{says.after}</Text>
    </View>
  );
}

interface NoteProps {
  note: HandedNote;
  theme: PluginTheme;
}

// How far the last agent it was sent to has got with the thread, and since when, and which of the others
// still have it: on one line, or where there's no room for that, on more, whose first dots are out of it.
function Note({ note, theme }: NoteProps): ReactElement {
  const styles = useStyles(theme);
  const { since, others } = note;

  return (
    <View style={styles.clip}>
      <View style={styles.parts}>
        <View style={styles.part}>
          <Text style={styles.dot} />
          <Agent note={note} theme={theme} />
          {since === undefined ? null : (
            <>
              <Text style={styles.dot}>·</Text>
              <Ago since={since} theme={theme} />
            </>
          )}
        </View>
        {others.map((other) => (
          <View key={other.agent} style={styles.part}>
            <Text style={styles.dot}>·</Text>
            <Agent note={other} theme={theme} />
          </View>
        ))}
      </View>
    </View>
  );
}

interface HandedToProps {
  // Its ID, which what the thread's in is described by.
  id: string;
  thread: Pick<PullThread, "id">;
  theme: PluginTheme;
}

// Which agent the thread was last sent to, how far it's got with it, and since when, and why it couldn't
// be sent since, while there's something to say of either.
export function HandedTo({ id, thread, theme }: HandedToProps): ReactElement | null {
  const styles = useStyles(theme);
  const said = sentSaid(useContext(SendsThreadsContext), thread);

  return said === undefined ? null : (
    <View nativeID={id} style={styles.sent}>
      {said.note === undefined ? null : <Note note={said.note} theme={theme} />}
      <Why said={said.why} theme={theme} />
    </View>
  );
}
