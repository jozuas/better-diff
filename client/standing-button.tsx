import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Fragment, useContext, useMemo, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Ago } from "./ago-label";
import { FontSizesContext } from "./fonts";
import type { AgentNote } from "./handed";
import { Hoverable, TintLayer } from "./hoverable";
import { restMark } from "./key-events";
import { chordOf } from "./keymap";
import { opening, openLabel } from "./open-agent";
import { PullApartContext } from "./pull-apart";
import { PullReadContext, PullThreadsContext } from "./pull-context";
import { shownOf, standingLabel, standingOf } from "./pull-standing";
import type { StandingPart } from "./pull-standing";
import { SendsThreadsContext } from "./send-context";
import { ShortcutTip } from "./shortcut-tip";
import { shortcutText } from "./shortcuts";
import { ThreadFocusContext } from "./thread-focus";
import { onMac } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        button: { flexShrink: 1, minWidth: 0, borderRadius: 6 },
        face: {
          height: fonts.button,
          justifyContent: "center",
          paddingHorizontal: 6,
          borderRadius: 6,
          overflow: "hidden",
        },
        parts: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        warning: { color: theme.colors.statusWarning },
        opens: { textDecorationLine: "underline" },
        // From its left edge, which is by the diff's.
        tip: {
          top: "auto",
          bottom: "100%",
          left: 0,
          right: "auto",
          marginTop: 0,
          marginBottom: 4,
        },
      }),
    [theme, fonts],
  );
}

interface PartProps {
  part: StandingPart;
  theme: PluginTheme;
}

// What a part says.
function PartText({ part, theme }: PartProps): ReactElement {
  const styles = useStyles(theme);

  return <Text style={part.isWarning && styles.warning}>{shownOf(part)}</Text>;
}

// The same, of an agent, which opens it once pressed, where there's one to open.
function AgentPart({ of, ...said }: PartProps & { of: AgentNote }): ReactElement {
  const styles = useStyles(said.theme);
  const onOpen = opening(useContext(SendsThreadsContext), of.agent);

  return onOpen === undefined ? (
    <PartText {...said} />
  ) : (
    <Text
      accessibilityRole="link"
      accessibilityLabel={openLabel(of.says)}
      style={styles.opens}
      onPress={onOpen}
    >
      <PartText {...said} />
    </Text>
  );
}

function Part({ part, theme }: PartProps): ReactElement {
  const { since, of } = part;

  return (
    <>
      {of === undefined ? (
        <PartText part={part} theme={theme} />
      ) : (
        <AgentPart of={of} part={part} theme={theme} />
      )}
      {since === undefined ? null : (
        <>
          {" · "}
          <Ago since={since} isWithin theme={theme} />
        </>
      )}
    </>
  );
}

// What the branch's pull request stands at now, in parts.
function useStanding(): StandingPart[] {
  const pull = useContext(PullReadContext);
  const threads = useContext(PullThreadsContext);
  const apart = useContext(PullApartContext);
  const focused = useContext(ThreadFocusContext);
  const thread = useSyncExternalStore(focused.subscribe, focused.state);
  const { notes, answered, seen } = useContext(SendsThreadsContext);

  return standingOf(pull, {
    apart,
    listed: threads?.listed ?? [],
    notes,
    answered,
    seen,
    focused: thread,
  });
}

interface StandingButtonProps {
  // Shows the pull request in the sidebar.
  onPull: () => void;
  theme: PluginTheme;
}

// What the branch's pull request stands at, while it has one, which shows it in the sidebar once
// pressed, as its key does.
export function StandingButton({ onPull, theme }: StandingButtonProps): ReactElement | null {
  const styles = useStyles(theme);
  const parts = useStanding();

  return parts.length === 0 ? null : (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={standingLabel(parts)}
      dataSet={restMark}
      style={styles.button}
      onPress={onPull}
    >
      {({ hovered, pressed }) => (
        <>
          <View style={styles.face}>
            <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} />
            <Text selectable={false} numberOfLines={1} style={styles.parts}>
              {parts.map((part, at) => (
                <Fragment key={part.said}>
                  {at === 0 ? null : " · "}
                  <Part part={part} theme={theme} />
                </Fragment>
              ))}
            </Text>
          </View>
          <ShortcutTip
            shortcut={shortcutText(chordOf("panel", "pull", onMac()), onMac())}
            resting={hovered && !pressed}
            style={styles.tip}
            theme={theme}
          />
        </>
      )}
    </Hoverable>
  );
}
