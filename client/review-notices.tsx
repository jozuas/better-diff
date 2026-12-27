import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink, Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { IconButton } from "./icon-button";
import type { ReviewNotice, Severity } from "./posting-told";
import { TextButton } from "./text-button";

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
        link: { fontSize: fonts.small, color: theme.colors.accent },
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
    <ExternalLink href={url} accessibilityLabel="Open on GitHub">
      <Text style={styles.link}>Open on GitHub</Text>
    </ExternalLink>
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
        <TextButton
          label="Try again"
          accessibilityLabel="Try again"
          look="plain"
          disabled={false}
          onPress={onRetry}
          theme={theme}
        />
      )}
      {onDismiss === undefined ? null : (
        <IconButton label="Dismiss" icon="X" onPress={onDismiss} theme={theme} />
      )}
    </>
  );
}

interface NoticeProps extends NoticeButtonsProps {
  notice: ReviewNotice;
}

// Something the review says at its top, with a link to the page to go to for it, or what tries again
// what it's about.
function NoticeBox({ notice, theme, ...buttons }: NoticeProps): ReactElement {
  const styles = useStyles(theme);
  const { severity, said, url } = notice;

  return (
    <View role={severity === "error" ? "alert" : "status"} style={styles.notice}>
      <View style={styles.face}>
        <Face severity={severity} theme={theme} />
      </View>
      <View style={styles.words}>
        <Text selectable style={styles.said}>
          {said}
        </Text>
        <Page url={url} theme={theme} />
      </View>
      <NoticeButtons theme={theme} {...buttons} />
    </View>
  );
}

interface NoticesProps {
  notices: readonly ReviewNotice[];
  // What came of the last try, which can be dismissed.
  last: ReviewNotice | undefined;
  onRetry: () => void;
  onDismiss: () => void;
  theme: PluginTheme;
}

// What the review says at its top, one under another.
export function Notices({
  notices,
  last,
  onRetry,
  onDismiss,
  theme,
}: NoticesProps): ReactElement[] {
  return notices.map((notice) => (
    <NoticeBox
      key={notice.said}
      notice={notice}
      onRetry={notice.retries === true ? onRetry : undefined}
      onDismiss={notice === last ? onDismiss : undefined}
      theme={theme}
    />
  ));
}
