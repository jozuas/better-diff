import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useState } from "react";
import { Text, View } from "react-native";

import type { ThreadSection } from "./groups";
import { paseoMonospace } from "./listed-styles";
import { isBehind, PullApartContext } from "./pull-apart";
import { usePullStyles } from "./pull-styles";
import type { ListedThread } from "./pull-threads";
import { RowEndContext } from "./row-end";
import { HandedTo } from "./send-buttons";
import { WholeTip } from "./shortcut-tip";
import { ThreadComments } from "./thread-comments";
import { hunkEnd, marksOf, repliesSaid, whereSaid, wholeWhere } from "./thread-listing";
import { starterOf, threadStart } from "./thread-said";

// A thread, as the pull request's tab lists it.
export interface ThreadProps {
  listed: ListedThread;
  // The section it's listed in, who reads it, and whether there's something new in it for them.
  section: ThreadSection;
  viewer: string;
  isNew: boolean;
  theme: PluginTheme;
}

// Where a thread is, by its file's name and its line, cut short for the row's buttons, with its whole path
// once the pointer rests there.
export function Where({ listed, theme }: Pick<ThreadProps, "listed" | "theme">): ReactElement {
  const styles = usePullStyles(theme);
  const taken = useContext(RowEndContext);
  const [hovered, setHovered] = useState(false);

  return (
    <View
      style={styles.place}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <Text selectable={false} numberOfLines={1} style={[styles.where, { marginRight: taken }]}>
        {whereSaid(listed)}
      </Text>
      <WholeTip
        text={wholeWhere(listed)}
        detail={undefined}
        resting={hovered}
        style={styles.tip}
        theme={theme}
      />
    </View>
  );
}

// What a thread's marked with, if anything.
export function Marks({
  listed,
  section,
  viewer,
  theme,
}: Omit<ThreadProps, "isNew">): ReactElement | null {
  const styles = usePullStyles(theme);
  const isBehindNow = isBehind(useContext(PullApartContext));
  const marks = marksOf(listed, section, { viewer, isBehind: isBehindNow });

  return marks.length === 0 ? null : (
    <View style={styles.marks}>
      {marks.map((mark) => (
        <Text key={mark} selectable={false} style={styles.mark}>
          {mark}
        </Text>
      ))}
    </View>
  );
}

interface SentProps {
  // The ID of what's said of the agent the thread was sent to.
  sentTo: string;
}

type ThreadStartProps = Omit<ThreadProps, "section" | "viewer"> & SentProps;

// How a thread starts, and of the answers to it, how the last does, and how many comments it has, and
// which agent it was sent to.
export function ThreadStart({
  listed: { thread },
  isNew,
  sentTo,
  theme,
}: ThreadStartProps): ReactElement {
  const styles = usePullStyles(theme);
  const replies = repliesSaid(thread);

  return (
    <>
      <Text selectable={false} numberOfLines={2} style={styles.body}>
        {isNew ? <View style={styles.fresh} /> : null}
        <Text style={styles.author}>{starterOf(thread)}</Text> {threadStart(thread)}
      </Text>
      {replies === undefined ? null : (
        <View style={styles.line}>
          <Text selectable={false} numberOfLines={1} style={styles.reply}>
            ↳ <Text style={styles.author}>{replies.author}</Text> {replies.start}
          </Text>
          <Text selectable={false} style={styles.count}>
            {replies.count}
          </Text>
        </View>
      )}
      <HandedTo id={sentTo} thread={thread} theme={theme} />
    </>
  );
}

type WholeThreadProps = Pick<ThreadProps, "listed" | "theme"> & SentProps;

// All of a thread no diff here shows: the lines GitHub shows with it that it's on, its comments, and
// which agent it was sent to.
export function WholeThread({ listed: { thread }, sentTo, theme }: WholeThreadProps): ReactElement {
  const styles = usePullStyles(theme);
  const lines = hunkEnd(thread.hunk);

  return (
    <View style={styles.unfolded}>
      {lines === "" ? null : (
        <View dataSet={paseoMonospace}>
          <Text selectable style={styles.hunk}>
            {lines}
          </Text>
        </View>
      )}
      <ThreadComments thread={thread} theme={theme} />
      <HandedTo id={sentTo} thread={thread} theme={theme} />
    </View>
  );
}
