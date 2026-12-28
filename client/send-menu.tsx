import type { PluginTheme } from "@getpaseo/plugin";
import { TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Text, View } from "react-native";

import { bodyOf } from "../shared/review";
import { agentItems } from "./agent-items";
import type { AgentItem } from "./agent-items";
import { useCaretAtEnd } from "./caret";
import { editorKey } from "./comments";
import { agentsIn, agentsNotice } from "./feedback";
import type { AgentServer, Destination } from "./feedback";
import { caretAtEnd, handled, heard } from "./key-events";
import { Hinted } from "./key-strip";
import { useKeys, useTabRound } from "./keyboard";
import type { Rect } from "./menu";
import { Popup } from "./popup";
import { pullHintsIn } from "./pull-hints";
import { besidePosition, choiceOf, nextChoice, pointedChoice } from "./send-choice";
import { Agents } from "./send-menu-agents";
import { useSendMenuStyles } from "./send-menu-styles";
import type { SendMenuStyles } from "./send-menu-styles";
import type { Knowing } from "./thread-sending";
import { ignoreTypedOn } from "./typed-keys";
import { onMac, useLatest } from "./web";

interface NoteFieldProps {
  note: string;
  onNote: (text: string) => void;
  // The IDs of the list of agents, and of the one highlighted in it.
  agents: string;
  active: string | undefined;
  placeholderColor: string;
  styles: SendMenuStyles;
}

// What a note to the agent's written in: a line, which grows as it's written. Focus stays in it while
// another agent's highlighted, so it says which one is.
function NoteField({
  note,
  onNote,
  agents,
  active,
  placeholderColor,
  styles,
}: NoteFieldProps): ReactElement {
  return (
    <View style={styles.field}>
      <View style={styles.grows}>
        <Text aria-hidden selectable={false} style={[styles.text, styles.copy]}>
          {`${note}\u200B`}
        </Text>
        <TextInput
          accessibilityLabel="Note to the agent"
          aria-controls={agents}
          aria-activedescendant={active}
          placeholder="Add a note… (optional)"
          placeholderTextColor={placeholderColor}
          multiline
          autoFocus
          value={note}
          onChangeText={onNote}
          style={[styles.text, styles.input]}
        />
      </View>
    </View>
  );
}

// The workspace's agents, as they are once the menu's opened, at a time in milliseconds since 1970,
// and what there is to say while there's none to choose.
function useAgents(server: AgentServer, workspace: string, at: number) {
  const { data, error, isPending } = useQuery({
    queryKey: ["better-diff agents to send to", workspace, at],
    queryFn: async () => {
      const listed = await agentsIn(server, workspace);

      return listed;
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  return {
    listed: data,
    notice: agentsNotice({ pending: isPending, error, agents: data }),
  };
}

interface Highlighted {
  highlighted: number | undefined;
  // Hears the pointer move on the item at the place.
  onPoint: (at: number) => void;
}

// The item highlighted of the menu's, and what the keys do with it, in the element with the ID:
// Enter chooses it, once there's one, though it's pressed before the agents are listed, after
// `onEnter`, and ↓ and ↑ highlight another, while the caret's at the note's end, and else move it, as
// they would in a note of several lines. The pointer highlights one too.
function useHighlighted(
  menu: string,
  items: readonly AgentItem[],
  onEnter: { readonly current: () => void },
): Highlighted {
  const [moved, setMoved] = useState<number>();
  const [entered, setEntered] = useState(false);
  const { highlighted, choose } = choiceOf(items, moved);

  useEffect(() => {
    if (entered && choose !== undefined) {
      onEnter.current();
      choose();
    }
  }, [entered, choose, onEnter]);

  useKeys(menu, (event) => {
    const isEnter = editorKey(event) === "save";

    if (isEnter) {
      setEntered(true);
    }

    return isEnter;
  });
  useKeys(
    menu,
    (event) =>
      caretAtEnd(event.target) &&
      !event.isComposing &&
      handled(heard("sendNote", event, onMac()), (command) => {
        setMoved(nextChoice(items, highlighted, command));

        return true;
      }),
  );

  return {
    highlighted,
    onPoint: (at) => {
      setMoved(pointedChoice(items, highlighted, at));
    },
  };
}

interface HeadingProps {
  goesOn: string | undefined;
  leaves: string | undefined;
  styles: SendMenuStyles;
  children: string;
}

// What's over the agents, after which of them still have what's sent, and before what it leaves.
function Heading({ goesOn, leaves, styles, children }: HeadingProps): ReactElement {
  return (
    <>
      {goesOn === undefined ? null : (
        <Text selectable={false} style={styles.muted}>
          {goesOn}
        </Text>
      )}
      <Text selectable={false} style={styles.muted}>
        {children}
      </Text>
      {leaves === undefined ? null : (
        <Text selectable={false} style={styles.muted}>
          {leaves}
        </Text>
      )}
    </>
  );
}

interface SendMenuProps {
  // What's to be sent, as said of it, and where on the page what it's of is.
  what: string;
  of: Rect;
  // Which agents still have it, and go on with it, if any does.
  goesOn: string | undefined;
  // The agent that knows it, if there's one, which is the one highlighted at first.
  knowing?: Knowing | undefined;
  // What it leaves as it's sent, where that's to be said.
  leaves?: string | undefined;
  // When it was opened, in milliseconds since 1970.
  at: number;
  server: AgentServer;
  // The workspace's ID, whose agents they are.
  workspace: string;
  // What the note says, as it's written.
  note: string;
  onNote: (text: string) => void;
  onSend: (to: Destination) => void;
  onClose: () => void;
  theme: PluginTheme;
}

// What's in the menu.
function Choosing(props: Omit<SendMenuProps, "of" | "onClose">): ReactElement {
  const { what, goesOn, knowing, leaves, at, server, workspace, note, onNote, onSend, theme } =
    props;

  const styles = useSendMenuStyles(theme);
  const menu = useId();
  const agents = useId();
  const { listed, notice } = useAgents(server, workspace, at);
  const latest = useLatest(onSend);

  const items = useMemo(
    () =>
      agentItems({ agents: listed, now: at, knowing }, (to) => {
        latest.current(to);
      }),
    [listed, at, knowing, latest],
  );

  // Whoever takes Enter for the end of a paragraph of the note types on.
  const onEnter = useLatest(() => {
    if (bodyOf(note) !== undefined) {
      ignoreTypedOn();
    }
  });

  const { highlighted, onPoint } = useHighlighted(menu, items.flat(), onEnter);
  const choices = items.flat().filter(({ disabled }) => !disabled).length;

  useCaretAtEnd(menu);
  useTabRound(menu);

  const rowId = useCallback((row: number) => `${agents}-${row}`, [agents]);

  return (
    <View nativeID={menu} style={styles.menu}>
      <Hinted focused hints={() => pullHintsIn.sendNote(choices, onMac())} />
      <NoteField
        note={note}
        onNote={onNote}
        agents={agents}
        active={highlighted === undefined ? undefined : rowId(highlighted)}
        placeholderColor={theme.colors.foregroundMuted}
        styles={styles}
      />
      <Heading goesOn={goesOn} leaves={leaves} styles={styles}>
        {notice ?? `Send ${what} to`}
      </Heading>
      <Agents
        id={agents}
        items={items}
        highlighted={highlighted}
        onPoint={onPoint}
        rowId={rowId}
        styles={styles}
      />
    </View>
  );
}

// Asks which of the workspace's agents, as they are now, to send what to, with a note from the user
// to it, over them. The note has focus once the menu opens, while the agents are still listed, so
// nothing typed is lost, and the agent that knows what's sent is highlighted, or else the first:
// Enter, or a press, sends to one.
export function SendMenu({ of, onClose, ...choosing }: SendMenuProps): ReactElement {
  const { what, theme } = choosing;

  return (
    <Popup
      role="dialog"
      label={`Send ${what} to an agent`}
      point={of}
      place={(_, size, window) => besidePosition(of, size, window)}
      onClose={onClose}
      theme={theme}
    >
      <Choosing {...choosing} />
    </Popup>
  );
}
