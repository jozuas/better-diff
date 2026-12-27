import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useId } from "react";
import { Text, View } from "react-native";

import type { PullSection } from "./groups";
import { useCommands } from "./keyboard";
import { pullHintsIn } from "./pull-hints";
import { PullItem } from "./pull-item";
import type { PullMoving } from "./pull-moving";
import { useStyles } from "./sidebar-styles";
import { pullItemCommand } from "./thread-keys";
import { sectionHeading } from "./thread-sections";
import { onMac } from "./web";

interface PullHeadingProps {
  section: PullSection;
  // How many it lists.
  count: number;
  expanded: boolean;
  onToggle: () => void;
  moving: PullMoving;
  theme: PluginTheme;
}

// A section's heading in the pull request's tab, which collapses it, or expands it, once pressed, as →
// and ← do.
export function PullHeading({
  section,
  count,
  expanded,
  onToggle,
  moving: { focus, movesFrom, leadsFrom },
  theme,
}: PullHeadingProps): ReactElement {
  const styles = useStyles(theme);
  const place = `heading:${section}` as const;
  const id = useId();
  const heading = sectionHeading(section, count);

  useCommands(id, "pullItem", (command) => {
    pullItemCommand(command, {
      ...movesFrom(place),
      onFold: (isFolded) => {
        if (isFolded === expanded) {
          onToggle();
        }
      },
    });

    return true;
  });

  return (
    <PullItem
      id={id}
      place={place}
      focus={focus}
      label={heading}
      hints={() => pullHintsIn.heading({ expanded, ...leadsFrom(place) }, onMac())}
      aria-expanded={expanded}
      style={styles.headingRow}
      onPress={onToggle}
    >
      {({ hovered }) => (
        <>
          <View style={styles.toggle}>
            <View
              style={[
                styles.triangle,
                hovered && styles.hoveredTriangle,
                expanded && styles.turned,
              ]}
            />
          </View>
          <Text selectable={false} accessibilityRole="header" style={styles.heading}>
            {heading}
          </Text>
        </>
      )}
    </PullItem>
  );
}
