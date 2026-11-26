import type { ReactElement } from "react";
import { memo, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { Commit } from "../shared/comparison";
import type { CommitKeys } from "./commit-keys";
import { commitLabel, committedAgo } from "./commit-lists";
import type { CommitStyles } from "./commit-styles";
import { KeyboardFocusContext } from "./focus";
import type { CommitGroup } from "./groups";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import type { CommandIn } from "./keymap";
import { lookOf } from "./reveal";
import { moreCommits } from "./sidebar-stops";
import type { SidebarStyles } from "./sidebar-styles";
import { onMac } from "./web";

// What a commit's row, or the one that lists more, hears keys with.
export type OnCommitKey = (
  command: CommandIn<"commit">,
  row: CommitKeys,
  repeat: boolean,
) => boolean;

// Whether focus is in a row, and what hears it come and go.
function useRowFocus() {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return {
    focused,
    revealed: focused || hovered,
    handlers: {
      onFocus: () => {
        setFocused(true);
      },
      onBlur: () => {
        setFocused(false);
      },
      onHoverIn: () => {
        setHovered(true);
      },
      onHoverOut: () => {
        setHovered(false);
      },
    },
  };
}

interface CommitRowProps {
  group: CommitGroup;
  commit: Commit;
  // Whether the committed files are narrowed to it.
  selected: boolean;
  // When the rows were rendered, in milliseconds since 1970.
  now: number;
  onSelect: (group: CommitGroup, hash: string) => void;
  onCommitKey: OnCommitKey;
  styles: SidebarStyles;
  commitStyles: CommitStyles;
}

// A commit's row: its subject, and at its end its author's name, its short hash and how long ago it
// was committed. Pressed, it narrows the committed files to the commit's. With focus in it, keys
// move focus on through the sidebar, → moves it into the commit's files' diffs, and Escape selects
// none again.
function RowOfCommit({
  group,
  commit,
  selected,
  now,
  onSelect,
  onCommitKey,
  styles,
  commitStyles,
}: CommitRowProps): ReactElement {
  const stop = useMemo(() => ({ group, path: commit.hash }), [group, commit.hash]);
  const { focused, revealed, handlers } = useRowFocus();
  const look = lookOf(selected, true, revealed);
  const id = useId();
  const focus = useContext(KeyboardFocusContext);
  const buttonRef = useRef<View>(null);

  useLayoutEffect(
    () =>
      focus.addRow(stop, {
        focus: () => {
          buttonRef.current?.focus();
        },
      }),
    [focus, stop],
  );

  useCommands(id, "commit", (command, _own, repeat) => onCommitKey(command, { stop }, repeat));

  return (
    <View role="listitem" nativeID={id}>
      <Hinted focused={focused} hints={() => hintsIn.commit(onMac())} />
      <Pressable
        ref={buttonRef}
        tabIndex={-1}
        accessibilityRole="button"
        accessibilityLabel={commitLabel(commit)}
        accessibilityState={{ selected }}
        style={[styles.row, styles[look]]}
        onPress={() => {
          onSelect(group, commit.hash);
        }}
        {...handlers}
      >
        <View style={commitStyles.line}>
          <Text
            numberOfLines={1}
            style={[styles.path, commitStyles.subject, look === "plain" && styles.dimmedPath]}
          >
            {commit.subject}
          </Text>
          <Text numberOfLines={1} style={commitStyles.author}>
            {commit.author}
          </Text>
          <Text style={commitStyles.detail}>{commit.short}</Text>
          <Text style={commitStyles.detail}>{committedAgo(commit, now)}</Text>
        </View>
      </Pressable>
    </View>
  );
}

// Rendered again only once what it's rendered with changes, as once it's selected, and not with
// each of the sidebar's renders.
export const CommitRow = memo(RowOfCommit);

interface MoreRowProps {
  group: CommitGroup;
  onMore: () => void;
  onCommitKey: OnCommitKey;
  styles: SidebarStyles;
  commitStyles: CommitStyles;
}

// The row after a group's commits, while it has more than it lists, which lists more of them. It
// takes focus as a commit's row does, and Enter presses it.
export function MoreRow({
  group,
  onMore,
  onCommitKey,
  styles,
  commitStyles,
}: MoreRowProps): ReactElement {
  const stop = useMemo(() => ({ group, path: moreCommits }), [group]);
  const { focused, revealed, handlers } = useRowFocus();
  const id = useId();
  const focus = useContext(KeyboardFocusContext);
  const buttonRef = useRef<View>(null);

  useLayoutEffect(
    () =>
      focus.addRow(stop, {
        focus: () => {
          buttonRef.current?.focus();
        },
      }),
    [focus, stop],
  );

  useCommands(id, "commit", (command, _own, repeat) => onCommitKey(command, { stop }, repeat));

  return (
    <View role="listitem" nativeID={id}>
      <Hinted focused={focused} hints={() => hintsIn.moreCommits(onMac())} />
      <Pressable
        ref={buttonRef}
        tabIndex={-1}
        accessibilityRole="button"
        accessibilityLabel="Show more commits"
        style={[styles.row, styles[lookOf(false, false, revealed)]]}
        onPress={onMore}
        {...handlers}
      >
        <Text style={commitStyles.more}>Show more commits</Text>
      </Pressable>
    </View>
  );
}
