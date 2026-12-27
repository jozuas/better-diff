import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { memo, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { diffRpc } from "../shared/diff";
import { rowActions } from "./actions";
import type { Controls } from "./actions";
import { FileLabel } from "./file-label";
import { KeyboardFocusContext } from "./focus";
import { isOpen, isReached } from "./groups";
import type { GroupName, Open, OpenFile, SectionName } from "./groups";
import { Hoverable } from "./hoverable";
import { handled, heard } from "./key-events";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands, useContextMenu, useKeys } from "./keyboard";
import type { CommandIn } from "./keymap";
import { fileMark } from "./marked";
import { headingLabel } from "./marks";
import type { Reviewed } from "./marks";
import type { Point } from "./menu";
import { lookOf } from "./reveal";
import { RowHints } from "./row-hints";
import { ReviewedCount, RowMarks } from "./row-marks";
import { withShift } from "./shift";
import { SidebarButtons } from "./sidebar-buttons";
import { groupBar, rowBar } from "./sidebar-keys";
import type { HeadingKeys, RowKeys } from "./sidebar-keys";
import type { SidebarStop } from "./sidebar-stops";
import type { SidebarStyles as Styles } from "./sidebar-styles";
import type { Selected } from "./tab-state";
import { onMac, pointUnder, useInsetFocusRing } from "./web";

// Whether the pointer is over a row or focus is in it, which reveals its buttons, and what hears
// each, for each of the row's pressables. The pointer leaves one before it enters the next, and a
// pressable inside another takes the pointer from it.
function useReveal() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  return {
    revealed: hovered || focused,
    focused,
    reveal: {
      onHoverIn: () => {
        setHovered(true);
      },
      onHoverOut: () => {
        setHovered(false);
      },
      onFocus: () => {
        setFocused(true);
      },
      onBlur: () => {
        setFocused(false);
      },
    },
  };
}

// What the sidebar's rows and headings hear things with, each with the row's file or the heading's
// group.
export interface StopHandlers {
  // Hears whether Shift was held.
  onPress: (file: OpenFile, shift: boolean) => void;
  // Hear each command a key gives with focus in a file's row, or a group's heading, and whether the
  // key is held down, and say whether they did anything with it.
  onRowKey: (command: CommandIn<"row">, row: RowKeys, repeat: boolean) => boolean;
  onHeadingKey: (command: CommandIn<"heading">, heading: HeadingKeys, repeat: boolean) => boolean;
  // Hears where the row's menu opens, as where it was right-clicked.
  onMenu: (file: OpenFile, point: Point) => void;
  // Hears that an action runs from the row or heading while focus is in it.
  onHold: (stop: SidebarStop) => void;
}

interface FileRowProps extends Omit<StopHandlers, "onHeadingKey"> {
  group: GroupName;
  path: string;
  // What its diff is of, where it's a submodule or a repository inside the worktree.
  kind: RpcOutput<typeof diffRpc>["kind"] | undefined;
  // How many review comments are pending on its diff.
  pending: number;
  // How far its review is, if it can be marked as reviewed.
  reviewed: Reviewed | undefined;
  // Whether its group lists other files, to select with it.
  others: boolean;
  // What's open, as the row shows it.
  open: Open | undefined;
  controls: Controls;
  styles: Styles;
  theme: PluginTheme;
}

// The file's row, whose button opens the file. With focus in it, keys move focus on through the
// sidebar, and Enter and Backspace, with Shift or without, run the row's actions, as its buttons do.
function RowOfFile({
  group,
  path,
  kind,
  pending,
  reviewed,
  others,
  open,
  onPress,
  onRowKey,
  onMenu,
  onHold,
  controls,
  styles,
  theme,
}: FileRowProps): ReactElement {
  const file = useMemo(() => ({ group, path }), [group, path]);
  const { revealed, focused, reveal } = useReveal();
  const opened = isOpen(open, group, path);
  const look = lookOf(opened, isReached(open, group, path), revealed);
  const id = useId();
  const button = useId();
  const said = useId();
  const focus = useContext(KeyboardFocusContext);
  const actions = rowActions(open, file, kind);

  const buttonRef = useRef<View>(null);

  // Focus moves to the button that opens the file once keys reach the row, while the row shows.
  useLayoutEffect(
    () =>
      focus.addRow(file, {
        focus: () => {
          buttonRef.current?.focus();
        },
      }),
    [focus, file],
  );

  const bar = rowBar(actions, () => {
    if (focused) {
      onHold(file);
    }
  });

  useInsetFocusRing(button);
  useContextMenu(id, (point) => {
    onMenu(file, point);
  });
  useKeys(id, (event) =>
    handled(heard("row", event, onMac()), (command) =>
      onRowKey(
        command,
        {
          stop: file,
          bar,
          own: event.target?.id === button,
          markable: reviewed !== undefined,
          onMenu: () => {
            onMenu(file, pointUnder(id));
          },
        },
        event.repeat,
      ),
    ),
  );

  return (
    <View role="listitem" nativeID={id} dataSet={fileMark(path)}>
      <RowHints
        focused={focused}
        file={file}
        open={open}
        bar={bar}
        others={others}
        reviewed={reviewed}
      />
      <Pressable
        ref={buttonRef}
        nativeID={button}
        tabIndex={-1}
        accessibilityRole="button"
        accessibilityLabel={path}
        aria-describedby={said}
        accessibilityState={{ selected: opened }}
        style={[styles.row, styles[look]]}
        onPress={(event) => {
          onPress(file, withShift(event));
        }}
        {...reveal}
      >
        <FileLabel path={path} style={[styles.path, look === "plain" && styles.dimmedPath]}>
          <RowMarks id={said} count={pending} reviewed={reviewed} styles={styles} theme={theme} />
        </FileLabel>
      </Pressable>
      <SidebarButtons
        {...actions}
        place="row"
        level="part"
        onRun={bar.onRun}
        look={look}
        background={styles[look]}
        controls={controls}
        reveal={reveal}
        theme={theme}
      />
    </View>
  );
}

// Rendered again only once what it's rendered with changes, as once its file opens or the controls
// change, and not with each of the sidebar's renders, as with each key typed in the filter.
export const FileRow = memo(RowOfFile);

interface GroupHeadingProps extends Pick<StopHandlers, "onHeadingKey" | "onHold"> {
  // The group, of files or of commits: its name, what it's called, and its heading.
  group: { name: SectionName; title: string; heading: string };
  // The group of files its view shows: its own, or for a group of commits, the committed files.
  shows: GroupName;
  // All of the files of the group it shows, which its actions act on, while it has any and lists
  // them all. None for a group of commits.
  files: string[] | undefined;
  // How many of the files it lists are marked as reviewed, once it says.
  reviewed?: string | undefined;
  open: boolean;
  // For a group of commits, what its heading selects in Commits.
  selects?: Selected | undefined;
  onOpen: () => void;
  expanded: boolean;
  onToggle: () => void;
  // Whether there's another heading, or the filter, for keys to move focus to.
  leadsOn: boolean;
  controls: Controls;
  styles: Styles;
  theme: PluginTheme;
}

// The group's heading, which opens the group, after the triangle that collapses and expands it,
// with the actions on all its files while it lists them all. With focus in it, keys move focus on
// through the sidebar, ← and → collapse and expand the group, → once it's expanded opens it with
// focus in its diff, and Shift+Enter and Shift+Backspace run its actions, as its buttons do.
export function GroupHeading({
  group: { name, title, heading },
  shows,
  files,
  reviewed,
  open,
  selects,
  onOpen,
  expanded,
  onToggle,
  leadsOn,
  onHeadingKey,
  onHold,
  controls,
  styles,
  theme,
}: GroupHeadingProps): ReactElement {
  const { revealed, focused, reveal } = useReveal();
  const look = lookOf(open, true, revealed);
  const id = useId();
  const button = useId();
  const focus = useContext(KeyboardFocusContext);

  const buttonRef = useRef<View>(null);

  // Focus moves to the button that opens the group once keys reach the heading.
  useLayoutEffect(
    () =>
      focus.addHeading(name, {
        focus: () => {
          buttonRef.current?.focus();
        },
      }),
    [focus, name],
  );

  const bar = groupBar(shows, files, () => {
    if (focused) {
      onHold({ group: name });
    }
  });

  useInsetFocusRing(button);
  useCommands(id, "heading", (command, _own, repeat) =>
    onHeadingKey(
      command,
      { stop: { group: name }, shows, bar, expanded, open, selects, onToggle, onOpen },
      repeat,
    ),
  );

  return (
    <View nativeID={id}>
      <Hinted
        focused={focused}
        hints={() => hintsIn.heading({ file: bar, expanded, others: leadsOn }, onMac())}
      />
      <Pressable tabIndex={-1} style={[styles.headingRow, styles[look]]} {...reveal}>
        <Hoverable
          accessibilityRole="button"
          accessibilityLabel={title}
          aria-expanded={expanded}
          style={styles.toggle}
          onPress={onToggle}
          {...reveal}
        >
          {({ hovered }) => (
            <View
              style={[
                styles.triangle,
                hovered && styles.hoveredTriangle,
                expanded && styles.turned,
              ]}
            />
          )}
        </Hoverable>
        <Pressable
          ref={buttonRef}
          nativeID={button}
          tabIndex={-1}
          accessibilityRole="button"
          accessibilityLabel={headingLabel(heading, reviewed)}
          accessibilityState={{ selected: open }}
          style={styles.headingButton}
          onPress={onOpen}
          {...reveal}
        >
          <Text accessibilityRole="header" style={styles.heading}>
            {heading}
          </Text>
          <ReviewedCount said={reviewed} styles={styles} />
        </Pressable>
      </Pressable>
      {bar === undefined ? null : (
        <SidebarButtons
          actions={[...bar.actions]}
          row={bar.bar}
          place="heading"
          level="file"
          target={bar.target}
          onRun={bar.onRun}
          look={look}
          background={styles[look]}
          controls={controls}
          reveal={reveal}
          theme={theme}
        />
      )}
    </View>
  );
}
