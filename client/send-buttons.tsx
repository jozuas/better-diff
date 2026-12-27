import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { PullThread } from "../shared/pull-threads";
import { Ago } from "./ago-label";
import { FontSizesContext } from "./fonts";
import { isStuck, sendAllLook } from "./handed";
import type { AgentNote, HandedNote } from "./handed";
import { Hoverable } from "./hoverable";
import { chordOf } from "./keymap";
import { opening, openLabel } from "./open-agent";
import { SendsThreadsContext } from "./send-context";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { partId, sentSaid } from "./unsent";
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
        opens: { flexShrink: 1, minWidth: 0 },
        says: { flexDirection: "row", flexShrink: 1, minWidth: 0 },
        under: { textDecorationLine: "underline" },
        title: { flexShrink: 1 },
        around: { flexShrink: 0 },
        warning: { color: theme.colors.statusWarning },
      }),
    [theme, fonts],
  );
}

interface WhyProps {
  // Its ID, where something's described by it.
  id?: string;
  // What says why, if there's something to say.
  said: string | undefined;
  theme: PluginTheme;
}

// Why threads couldn't be sent, where that was asked for.
function Why({ id, said, theme }: WhyProps): ReactElement | null {
  const styles = useStyles(theme);

  return said === undefined ? null : (
    <Text nativeID={id} numberOfLines={4} style={styles.why}>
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
  // The ID of what's said of it.
  id: string;
  note: AgentNote;
  theme: PluginTheme;
}

// An agent, and how far it's got with the thread, underlined while the pointer's over it, where that
// opens it.
function AgentText({ id, note, hovered, theme }: AgentProps & { hovered: boolean }): ReactElement {
  const styles = useStyles(theme);
  const { says } = note;
  const text = [styles.text, isStuck(note) && styles.warning, hovered && styles.under];

  return (
    <View nativeID={id} style={styles.says}>
      <Text style={[text, styles.around]}>{says.before}</Text>
      <Text numberOfLines={1} style={[text, styles.title]}>
        {says.title}
      </Text>
      <Text style={[text, styles.around]}>{says.after}</Text>
    </View>
  );
}

// The same, which opens the agent once pressed, where there's one to open.
function Agent(props: AgentProps): ReactElement {
  const styles = useStyles(props.theme);
  const { agent, says } = props.note;
  const onOpen = opening(useContext(SendsThreadsContext), agent);

  return onOpen === undefined ? (
    <AgentText hovered={false} {...props} />
  ) : (
    <Hoverable
      accessibilityRole="link"
      accessibilityLabel={openLabel(says)}
      style={styles.opens}
      onPress={onOpen}
    >
      {({ hovered }) => <AgentText hovered={hovered} {...props} />}
    </Hoverable>
  );
}

interface NoteProps {
  // The ID of all that's said of sending the thread.
  id: string;
  note: HandedNote;
  theme: PluginTheme;
}

// How far the last agent it was sent to has got with the thread, and since when, and which of the others
// still have it: on one line, or where there's no room for that, on more, whose first dots are out of it.
function Note({ id, note, theme }: NoteProps): ReactElement {
  const styles = useStyles(theme);
  const { since, others } = note;

  return (
    <View style={styles.clip}>
      <View style={styles.parts}>
        <View style={styles.part}>
          <Text style={styles.dot} />
          <Agent id={partId(id, 0)} note={note} theme={theme} />
          {since === undefined ? null : (
            <>
              <Text style={styles.dot}>·</Text>
              <View nativeID={partId(id, "since")}>
                <Ago since={since} theme={theme} />
              </View>
            </>
          )}
        </View>
        {others.map((other, at) => (
          <View key={other.agent} style={styles.part}>
            <Text style={styles.dot}>·</Text>
            <Agent id={partId(id, at + 1)} note={other} theme={theme} />
          </View>
        ))}
      </View>
    </View>
  );
}

interface HandedToProps {
  // Its ID, by which those of its parts are, which what the thread's in is described by.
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
    <View style={styles.sent}>
      {said.note === undefined ? null : <Note id={id} note={said.note} theme={theme} />}
      <Why id={partId(id, "why")} said={said.why} theme={theme} />
    </View>
  );
}
