import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useMemo } from "react";
import { Text } from "react-native";

import { useBarStyles } from "./commit-bar-styles";
import { KeyboardFocusContext } from "./focus";
import { Hoverable } from "./hoverable";
import { PullApartContext } from "./pull-apart";
import { sinceYoursSaid } from "./selecting";
import { ShowsOverview } from "./shows-overview";
import { LastSinceContext, SinceYoursContext } from "./since-review";
import type { SinceYours } from "./since-review";
import type { Selected } from "./tab-state";
import { useLatest } from "./web";

interface TellsSinceYoursProps {
  // How many files have changed since the last review, while Commits has a row of them.
  count: number | undefined;
  // Selects what's given in Commits.
  onSelect: (selected: Selected) => void;
  children: ReactNode;
}

// Has what's in it know what to say on the pull request of what's changed since the viewer's review of
// it, which shows that, and able to show its overview.
export function TellsSinceYours({ count, onSelect, children }: TellsSinceYoursProps): ReactElement {
  const said = sinceYoursSaid(count, useContext(LastSinceContext), useContext(PullApartContext));
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(onSelect);

  const since = useMemo<SinceYours | undefined>(
    () =>
      said === undefined
        ? undefined
        : {
            said,
            onShow: () => {
              latest.current("sinceReview");
              focus.showTop({ group: "committed", shows: "sinceReview" });
            },
            onInto: () => {
              latest.current("sinceReview");
              focus.toGroup("committed", "sinceReview", true);
            },
          },
    [said, latest, focus],
  );

  return (
    <ShowsOverview onSelect={onSelect}>
      <SinceYoursContext value={since}>{children}</SinceYoursContext>
    </ShowsOverview>
  );
}

// The same, after what's said of the reviews in the pull request's overview, while there's any.
export function SinceYoursLink({ theme }: { theme: PluginTheme }): ReactElement | null {
  const styles = useBarStyles(theme);
  const since = useContext(SinceYoursContext);

  return since === undefined ? null : (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={since.said}
      style={styles.link}
      onPress={since.onShow}
    >
      {({ hovered }) => (
        <Text selectable={false} style={[styles.linkText, hovered && styles.linkOver]}>
          {since.said}
        </Text>
      )}
    </Hoverable>
  );
}
