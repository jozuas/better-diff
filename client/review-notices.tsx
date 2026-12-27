import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink, Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { IconButton } from "./icon-button";
import { useCommands } from "./keyboard";
import type { ListFocus } from "./list-focus";
import { stillUnresolved } from "./posting-told";
import type { ReviewNotice, Severity } from "./posting-told";
import { PullThreadsContext } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import { noticesCommand } from "./review-commands";
import { SaidText } from "./said-text";
import { TabStop } from "./tab-stop";
import { focusLastStop, focusStep } from "./tab-stops";
import { TextButton } from "./text-button";
import { wholeWhere, whereSaid } from "./thread-listing";
import { pageOf } from "./thread-said";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () => ({
      ...StyleSheet.create({
        notice: {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          marginHorizontal: 12,
          marginTop: 8,
          paddingLeft: 10,
          paddingRight: 4,
          paddingVertical: 4,
          borderRadius: 6,
          backgroundColor: theme.colors.surface2,
        },
        // As tall as the button beside it, which it's centred on one line with.
        face: { height: fonts.button, justifyContent: "center" },
        words: {
          flex: 1,
          paddingVertical: Math.round((fonts.button - 1.4 * fonts.small) / 2),
          gap: 4,
          alignItems: "flex-start",
        },
        said: {
          fontSize: fonts.small,
          lineHeight: Math.round(1.4 * fonts.small),
          color: theme.colors.foreground,
        },
        reason: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        links: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 12,
          rowGap: 4,
        },
        thread: { borderRadius: 4 },
        // Not in the theme's accent, which some dark themes have too dark to read.
        link: {
          fontSize: fonts.small,
          color: theme.colors.foreground,
          textDecorationLine: "underline",
        },
      }),
      icon: fonts.buttonIcon,
      faces: {
        done: { icon: "CircleCheck", color: theme.colors.statusSuccess },
        warning: { icon: "TriangleAlert", color: theme.colors.statusWarning },
        error: { icon: "CircleAlert", color: theme.colors.statusDanger },
      },
      awaited: theme.colors.foregroundMuted,
    }),
    [theme, fonts],
  );
}

interface FaceProps {
  severity: Severity;
  theme: PluginTheme;
}

// How it matters, at a glance: an icon, or while something's awaited, what turns.
function Face({ severity, theme }: FaceProps): ReactElement {
  const { icon, faces, awaited } = useStyles(theme);

  if (severity === "waiting") {
    return <ActivityIndicator size={icon} color={awaited} />;
  }

  const face = faces[severity];

  return <Icon name={face.icon} size={icon} color={face.color} />;
}

// The page to go to for what's said, if there's one.
function Page({
  url,
  theme,
}: Pick<ReviewNotice, "url"> & { theme: PluginTheme }): ReactElement | null {
  const styles = useStyles(theme);

  return url === undefined ? null : (
    <TabStop does="Open on GitHub" among="notices">
      <ExternalLink href={url} accessibilityLabel="Open on GitHub">
        <Text style={styles.link}>Open on GitHub</Text>
      </ExternalLink>
    </TabStop>
  );
}

interface UnresolvedProps {
  // The threads it says weren't resolved, those that still aren't, and what shows one in its diff.
  unresolved: readonly ListedThread[];
  onShowThread: (thread: ListedThread) => void;
  theme: PluginTheme;
}

// A thread to resolve yet, in the diff that shows it, or where none does, on GitHub.
function Unresolved({
  listed,
  onShowThread,
  theme,
}: Pick<UnresolvedProps, "onShowThread" | "theme"> & { listed: ListedThread }): ReactElement {
  const styles = useStyles(theme);
  const where = <Text style={styles.link}>{whereSaid(listed)}</Text>;

  return listed.file === undefined ? (
    <TabStop does="Open on GitHub" among="notices">
      <ExternalLink
        href={pageOf(listed.thread)}
        accessibilityLabel={`Open thread on ${wholeWhere(listed)} on GitHub`}
      >
        {where}
      </ExternalLink>
    </TabStop>
  ) : (
    <TabStop does="Show thread" among="notices">
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={`Show thread on ${wholeWhere(listed)}`}
        style={styles.thread}
        onPress={() => {
          onShowThread(listed);
        }}
      >
        {() => where}
      </Hoverable>
    </TabStop>
  );
}

// Those, and the page to go to for what's said, if there are any.
function Links({
  url,
  unresolved,
  onShowThread,
  theme,
}: UnresolvedProps & Pick<ReviewNotice, "url">): ReactElement | null {
  const styles = useStyles(theme);

  return url === undefined && unresolved.length === 0 ? null : (
    <View style={styles.links}>
      <Page url={url} theme={theme} />
      {unresolved.map((listed) => (
        <Unresolved
          key={listed.thread.id}
          listed={listed}
          onShowThread={onShowThread}
          theme={theme}
        />
      ))}
    </View>
  );
}

interface NoticeButtonsProps {
  // Tries again what it's about, where there's something to, and takes it away, where that's for the
  // reader to do.
  onRetry: (() => void) | undefined;
  onDismiss: (() => void) | undefined;
  theme: PluginTheme;
}

function NoticeButtons({ onRetry, onDismiss, theme }: NoticeButtonsProps): ReactElement {
  return (
    <>
      {onRetry === undefined ? null : (
        <TabStop does="Try again" among="notices">
          <TextButton
            label="Try again"
            accessibilityLabel="Try again"
            look="plain"
            disabled={false}
            onPress={onRetry}
            theme={theme}
          />
        </TabStop>
      )}
      {onDismiss === undefined ? null : (
        <TabStop does="Dismiss" among="notices">
          <IconButton
            label="Dismiss"
            icon="X"
            shortcut="Dismiss"
            onPress={onDismiss}
            theme={theme}
          />
        </TabStop>
      )}
    </>
  );
}

interface NoticeProps extends NoticeButtonsProps, UnresolvedProps {
  notice: ReviewNotice;
}

// Something the review says at its top, with a link to the page to go to for it, and to each of the
// threads that are to be resolved yet, or what tries again what it's about.
function NoticeBox({
  notice,
  unresolved,
  onShowThread,
  theme,
  ...buttons
}: NoticeProps): ReactElement {
  const styles = useStyles(theme);
  const { severity, said, reason, url } = notice;

  return (
    <View role={severity === "error" ? "alert" : "status"} style={styles.notice}>
      <View style={styles.face}>
        <Face severity={severity} theme={theme} />
      </View>
      <View style={styles.words}>
        <SaidText said={said} style={styles.said} />
        {reason === undefined ? null : <SaidText said={reason} style={styles.reason} />}
        <Links url={url} unresolved={unresolved} onShowThread={onShowThread} theme={theme} />
      </View>
      <NoticeButtons theme={theme} {...buttons} />
    </View>
  );
}

interface NoticesProps extends Pick<UnresolvedProps, "onShowThread"> {
  notices: readonly ReviewNotice[];
  // What came of the last try, which can be dismissed.
  last: ReviewNotice | undefined;
  onRetry: () => void;
  onDismiss: () => void;
  focus: ListFocus;
  theme: PluginTheme;
}

// Has keys move focus to the last of the links and buttons in the notices, with the id, and from one to
// another, and on from the last to the message under them.
function useNoticeKeys(id: string, focus: ListFocus): void {
  useLayoutEffect(
    () =>
      focus.add("notices", {
        focus: () => {
          focusLastStop(id);
        },
      }),
    [focus, id],
  );
  useCommands(id, "notices", (command) => {
    noticesCommand(command, {
      onStep: (by) => focusStep(id, by),
      onMessage: () => {
        focus.to("message");
      },
    });

    return true;
  });
}

// What the review says at its top, one under another.
export function Notices({
  notices,
  last,
  onRetry,
  onDismiss,
  onShowThread,
  focus,
  theme,
}: NoticesProps): ReactElement {
  const listed = useContext(PullThreadsContext)?.listed ?? [];
  const id = useId();

  useNoticeKeys(id, focus);

  return (
    <View nativeID={id}>
      {notices.map((notice) => (
        <NoticeBox
          key={notice.said}
          notice={notice}
          onRetry={notice.retries === true ? onRetry : undefined}
          onDismiss={notice === last ? onDismiss : undefined}
          unresolved={stillUnresolved(notice, listed)}
          onShowThread={onShowThread}
          theme={theme}
        />
      ))}
    </View>
  );
}
