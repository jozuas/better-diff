import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { View } from "react-native";

import type { Controls } from "./actions";
import { headingNarrows, sectionOpen, selectedIn } from "./commit-keys";
import type { ListedSection } from "./commit-lists";
import { CommitRow, MoreRow } from "./commit-rows";
import type { OnCommitKey } from "./commit-rows";
import { useCommitStyles } from "./commit-styles";
import type { CommitGroup, Open, SectionName } from "./groups";
import { restingView } from "./keyboard";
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

interface CommitSectionsProps {
  sections: readonly ListedSection[];
  // What narrows the committed files, and what narrows them, and opens them.
  narrowed: Narrowed | undefined;
  onNarrow: (narrowed?: Narrowed) => void;
  open: Open | undefined;
  collapsed: readonly SectionName[];
  onToggle: (group: SectionName) => void;
  stops: CommitStops;
  controls: Controls;
  theme: PluginTheme;
}

// The groups of commits, in a pane of their own under those of files, which scrolls on its own. A
// group's heading narrows the committed files to all its commits', and a commit's row to that
// commit's.
export function CommitSections({
  sections,
  narrowed,
  onNarrow,
  open,
  collapsed,
  onToggle,
  stops,
  controls,
  theme,
}: CommitSectionsProps): ReactElement | null {
  const commitStyles = useCommitStyles(theme);

  if (sections.length === 0) {
    return null;
  }

  return (
    <ScrollView
      {...restingView}
      style={commitStyles.pane}
      contentContainerStyle={commitStyles.groups}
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
  );
}
