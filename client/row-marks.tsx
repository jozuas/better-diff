import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { Text, View } from "react-native";
import type { TextStyle } from "react-native";

import { Description } from "./announcements";
import { lapsedSaid, reviewedSaid } from "./marks";
import type { Reviewed } from "./marks";
import { fileDescribed } from "./pending-said";
import { pendingLabel } from "./review-list";
import type { SidebarStyles as Styles } from "./sidebar-styles";

interface PendingProps {
  count: number;
  styles: Styles;
  theme: PluginTheme;
}

// How many review comments are pending on the file, after its path, if any are.
function Pending({ count, styles, theme }: PendingProps): ReactElement | null {
  return count === 0 ? null : (
    <View accessibilityLabel={pendingLabel(count)} style={styles.pending}>
      <Icon name="MessageSquare" size={styles.pendingIcon} color={theme.colors.foregroundMuted} />
      <Text style={styles.pendingCount}>{count}</Text>
    </View>
  );
}

interface ReviewedMarkProps {
  reviewed: Reviewed | undefined;
  styles: Styles;
  theme: PluginTheme;
}

// A check after the path of a file marked as reviewed, and in its place once the file has changed,
// a hollow dot.
function ReviewedMark({ reviewed, styles, theme }: ReviewedMarkProps): ReactElement | null {
  if (reviewed === "reviewed") {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={reviewedSaid.reviewed}
        style={styles.pending}
      >
        <Icon name="Check" size={styles.pendingIcon} color={theme.colors.statusSuccess} />
      </View>
    );
  }

  const lapsed = lapsedSaid(reviewed);

  return lapsed === undefined ? null : (
    <View accessibilityRole="image" accessibilityLabel={lapsed} style={styles.lapsed}>
      <View style={styles.dot} />
    </View>
  );
}

interface RowMarksProps extends PendingProps, ReviewedMarkProps {
  // What says them of the row to a screen reader, which has it as its `aria-describedby`.
  id: string;
}

// What a file's row has after its path: how many review comments are pending on it, and how far its review
// is.
export function RowMarks({ id, count, reviewed, styles, theme }: RowMarksProps): ReactElement {
  return (
    <>
      <Pending count={count} styles={styles} theme={theme} />
      <ReviewedMark reviewed={reviewed} styles={styles} theme={theme} />
      <Description id={id}>{fileDescribed(reviewed, count)}</Description>
    </>
  );
}

interface UnpushedProps {
  unpushed: boolean;
  // The name of the remote branch the head is pushed to, if there's one.
  to: string | undefined;
  style: TextStyle;
}

// An arrow on the row of a commit the remote branch hasn't.
export function Unpushed({ unpushed, to, style }: UnpushedProps): ReactElement | null {
  return unpushed && to !== undefined ? (
    <Text role="img" accessibilityLabel={`Unpushed to ${to}`} style={style}>
      ↑
    </Text>
  ) : null;
}

interface ReviewedCountProps {
  said: string | undefined;
  styles: Styles;
}

// How many of the files under a group's heading are marked as reviewed, after it, once it says.
export function ReviewedCount({ said, styles }: ReviewedCountProps): ReactElement | null {
  return said === undefined ? null : <Text style={styles.reviewed}>{said}</Text>;
}
