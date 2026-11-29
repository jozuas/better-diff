import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useState } from "react";
import type { DimensionValue } from "react-native";
import { View } from "react-native";

import type { Controls } from "./actions";
import { headingNarrows, sectionOpen, selectedIn } from "./commit-keys";
import type { ListedSection } from "./commit-lists";
import { CommitRow, MoreRow } from "./commit-rows";
import type { OnCommitKey } from "./commit-rows";
import { useCommitStyles } from "./commit-styles";
import type { CommitGroup, Open, SectionName } from "./groups";
import { restingView } from "./keyboard";
import { commitsHeight } from "./resize";
import { Separator } from "./separator";
import { whileShown } from "./shown";
import { GroupHeading } from "./sidebar-rows";
import type { StopHandlers } from "./sidebar-rows";
import { useStyles } from "./sidebar-styles";
import type { Narrowed } from "./tab-state";

interface CommitSectionProps extends ListedSection {
  // Whether its heading shows as open: while the committed files are all of its commits'.
  open: boolean;
  onOpen: () => void;
  // The hash of the commit selected in it, if one is.
  selected: string | undefined;
  onSelect: (group: CommitGroup, hash: string) => void;
  expanded: boolean;
  onToggle: () => void;
  stops: CommitStops;
  controls: Controls;
  theme: PluginTheme;
}

// A group of commits: its heading, which shows all its commits' files, and while it's expanded,
// its commits' rows, the newest first, and the row that lists more of them, while it has more.
function CommitSection({
  section,
  commits,
  more,
  readAt,
  onMore,
  open,
  onOpen,
  selected,
  onSelect,
  expanded,
  onToggle,
  stops,
  controls,
  theme,
}: CommitSectionProps): ReactElement {
  const styles = useStyles(theme);
  const commitStyles = useCommitStyles(theme);

  return (
    <View style={styles.group}>
      <GroupHeading
        group={{ name: section.group, title: section.title, heading: section.heading }}
        shows="committed"
        files={undefined}
        open={open}
        onOpen={onOpen}
        expanded={expanded}
        onToggle={onToggle}
        onHeadingKey={stops.onHeadingKey}
        onHold={stops.onHold}
        controls={controls}
        styles={styles}
        theme={theme}
      />
      <View accessibilityRole="list" accessibilityLabel={section.heading}>
        {commits.map((commit) => (
          <CommitRow
            key={commit.hash}
            group={section.group}
            commit={commit}
            selected={selected === commit.hash}
            now={readAt}
            onSelect={onSelect}
            onCommitKey={stops.onCommitKey}
            styles={styles}
            commitStyles={commitStyles}
          />
        ))}
        {more ? (
          <MoreRow
            group={section.group}
            onMore={onMore}
            onCommitKey={stops.onCommitKey}
            styles={styles}
            commitStyles={commitStyles}
          />
        ) : null}
      </View>
    </View>
  );
}

// What the commits' groups' headings and rows hear things with.
export interface CommitStops extends Pick<StopHandlers, "onHeadingKey" | "onHold"> {
  onCommitKey: OnCommitKey;
}

const half: DimensionValue = "50%";

// The height the commits' pane is at most, from the one kept, if one is, as its separator is
// dragged, kept once it's let go, and no taller than leaves the files their room under the filter;
// and its height as it's laid out, which a drag starts from.
function usePaneHeight(kept: number | null, onKept: (height: number) => void, room: number) {
  const [wanted, setWanted] = useState(kept);
  const [height, setHeight] = useState(0);

  return {
    height,
    onLayout: whileShown((layout) => {
      setHeight(layout.height);
    }),
    // Half the room under the filter until a height's wanted.
    maxHeight: wanted === null ? half : commitsHeight(wanted, room),
    onResize: setWanted,
    onResized: (resized: number) => {
      setWanted(commitsHeight(resized, room));
      onKept(commitsHeight(resized, room));
    },
  };
}

interface CommitSectionsProps {
  sections: readonly ListedSection[];
  // What narrows the committed files, and what narrows them, and opens them.
  narrowed: Narrowed | undefined;
  onNarrow: (narrowed?: Narrowed) => void;
  open: Open | undefined;
  collapsed: readonly SectionName[];
  onToggle: (group: SectionName) => void;
  // The height the pane is at most, if one's been wanted, and what hears one wanted.
  height: number | null;
  onHeight: (height: number) => void;
  // The room under the filter, which the pane and the files above it share.
  room: number;
  stops: CommitStops;
  controls: Controls;
  theme: PluginTheme;
}

// The groups of commits, in a pane of their own under those of files, which scrolls on its own,
// under the separator that resizes it. A group's heading narrows the committed files to all its
// commits', and a commit's row to that commit's.
export function CommitSections({
  sections,
  narrowed,
  onNarrow,
  open,
  collapsed,
  onToggle,
  height: kept,
  onHeight,
  room,
  stops,
  controls,
  theme,
}: CommitSectionsProps): ReactElement | null {
  const commitStyles = useCommitStyles(theme);
  const { height, onLayout, maxHeight, onResize, onResized } = usePaneHeight(kept, onHeight, room);

  if (sections.length === 0) {
    return null;
  }

  return (
    <>
      <Separator
        orientation="horizontal"
        label="Commit list height"
        size={height}
        onResize={onResize}
        onResized={onResized}
        theme={theme}
      />
      <ScrollView
        {...restingView}
        style={[commitStyles.pane, { maxHeight }]}
        contentContainerStyle={commitStyles.groups}
        onLayout={onLayout}
      >
        {sections.map((listed) => (
          <CommitSection
            key={listed.section.group}
            {...listed}
            open={sectionOpen(listed.section.group, narrowed, open)}
            onOpen={() => {
              onNarrow(headingNarrows(listed.section.group));
            }}
            selected={selectedIn(narrowed, listed.section.group)}
            onSelect={(group, hash) => {
              onNarrow({ group, hash });
            }}
            expanded={!collapsed.includes(listed.section.group)}
            onToggle={() => {
              onToggle(listed.section.group);
            }}
            stops={stops}
            controls={controls}
            theme={theme}
          />
        ))}
      </ScrollView>
    </>
  );
}
