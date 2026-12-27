import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useState } from "react";
import { Text, View } from "react-native";

import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import { KeyboardFocusContext } from "./focus";
import { followLink } from "./follow-link";
import { GitHubLink } from "./github-link";
import { TintLayer } from "./hoverable";
import { useCommands } from "./keyboard";
import { pullHintsIn } from "./pull-hints";
import { PullItem } from "./pull-item";
import type { PullMoving } from "./pull-moving";
import { pullNamed } from "./pull-said";
import { usePullStyles } from "./pull-styles";
import { WholeTip } from "./shortcut-tip";
import { pullItemCommand } from "./thread-keys";
import { onMac } from "./web";

interface TitleLinkProps {
  // What it's found by, as its key opens it.
  id: string;
  page: string;
  shown: boolean;
  // Hears how much of the title's line it takes.
  onWidth: (width: number) => void;
  theme: PluginTheme;
}

// A link to the pull request on GitHub, at the title's end while the pointer is over it.
function TitleLink({ id, page, shown, onWidth, theme }: TitleLinkProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <View
      pointerEvents={shown ? "auto" : "none"}
      style={[styles.titleLink, !shown && styles.unseen]}
      onLayout={({ nativeEvent: { layout } }) => {
        onWidth(layout.width);
      }}
    >
      <GitHubLink id={id} href={page} label="Open pull request on GitHub" bare theme={theme} />
    </View>
  );
}

interface PullTitleProps {
  pullRequest: PullRequest;
  read: ThreadsRead | undefined;
  // Shows all of the pull request beside the sidebar.
  onOverview: () => void;
  moving: PullMoving;
  theme: PluginTheme;
}

// The bar at the top of the pull request's tab: its number, and its title once it's read, cut short at
// its end, for a link while the pointer is over it, and whole once the pointer rests on it. Pressed, it
// shows all of the pull request, from its overview.
export function PullTitle({
  pullRequest,
  read,
  onOverview,
  moving: { focus, movesFrom, leadsFrom },
  theme,
}: PullTitleProps): ReactElement {
  const styles = usePullStyles(theme);
  const bar = useId();
  const id = useId();
  const link = useId();
  const keyboard = useContext(KeyboardFocusContext);
  const [hovered, setHovered] = useState(false);
  const [width, setWidth] = useState(0);
  const { number, title, whole } = pullNamed(pullRequest, read);

  useCommands(bar, "pullItem", (command) => {
    pullItemCommand(command, {
      ...movesFrom("bar"),
      onInto:
        read === undefined
          ? undefined
          : () => {
              onOverview();
              keyboard.toOverview();
            },
      onGitHub: () => {
        followLink(link);
      },
    });

    return true;
  });

  return (
    <View
      nativeID={bar}
      style={styles.band}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <PullItem
        id={id}
        place="bar"
        focus={focus}
        label={whole}
        hints={() => pullHintsIn.bar({ isRead: read !== undefined, ...leadsFrom("bar") }, onMac())}
        style={styles.title}
        onPress={() => {
          onOverview();
          keyboard.showTop({ group: "committed", shows: "commits" });
        }}
      >
        {({ hovered: over, pressed }) => (
          <>
            <View style={styles.titleFace}>
              <TintLayer color={theme.colors.foreground} hovered={over} pressed={pressed} />
              <Text selectable={false} style={styles.number}>
                {number}
              </Text>
              <Text
                selectable={false}
                numberOfLines={1}
                style={[styles.titleText, { marginRight: hovered ? width : 0 }]}
              >
                {title}
              </Text>
            </View>
            <WholeTip
              text={whole}
              detail={undefined}
              resting={over && !pressed}
              style={styles.tip}
              theme={theme}
            />
          </>
        )}
      </PullItem>
      {read === undefined ? null : (
        <TitleLink id={link} page={read.url} shown={hovered} onWidth={setWidth} theme={theme} />
      )}
    </View>
  );
}
