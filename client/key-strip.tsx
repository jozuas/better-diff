import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useEffect, useId, useMemo, useRef, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import {
  KeyHintsContext,
  keyHints,
  KeysShownContext,
  ListShownContext,
  tabsToShow,
} from "./hint-store";
import type { KeyHints } from "./hint-store";
import { atRest } from "./key-events";
import { hintsIn, keeping } from "./key-hints";
import type { Hint } from "./key-hints";
import { useListener } from "./keyboard";
import type { Questions } from "./questions";
import type { SidebarTab } from "./tab-state";
import { onMac } from "./web";

interface HintedProps {
  // Whether focus is in the place it's rendered in.
  focused: boolean;
  hints: () => Hint[];
}

// Shows the hints `hints` gives, in the panel's strip, while focus is in the place it's rendered
// in, and none of its own once it isn't, or it's gone. Renders nothing itself.
export function Hinted({ focused, hints }: HintedProps): null {
  const shown = useContext(KeyHintsContext);
  const owner = useId();

  useEffect(() => {
    if (focused) {
      shown.show(owner, hints());
    } else {
      shown.hide(owner);
    }
  });

  useEffect(
    () => () => {
      shown.hide(owner);
    },
    [shown, owner],
  );

  return null;
}

interface KeyStripProps {
  theme: PluginTheme;
}

// A strip along the bottom of the panel, with the keys that work where focus is, and what each
// does, as lazygit's bottom line has them, so the keys are learnt from the keyboard too. One line,
// as tall with hints as without, which cuts off those it has no room for.
function KeyStrip({ theme }: KeyStripProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const hints = useContext(KeyHintsContext);
  const shown = useSyncExternalStore(hints.subscribe, hints.state);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        // One line: a hint it has no room for wraps to a line under it, out of sight.
        strip: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignContent: "flex-start",
          columnGap: 16,
          rowGap: 2 * fonts.small,
          height: 2 * fonts.small,
          paddingHorizontal: 12,
          overflow: "hidden",
          borderTopWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        // As tall as the strip, under its border.
        hint: {
          fontSize: fonts.small,
          lineHeight: 2 * fonts.small - 1,
          color: theme.colors.foregroundMuted,
        },
        keys: { fontWeight: "600", color: theme.colors.foreground },
      }),
    [theme, fonts],
  );

  return (
    <View role="note" accessibilityLabel="Keys" style={styles.strip}>
      {shown.map(({ keys, does }) => (
        <Text key={`${keys} ${does}`} selectable={false} numberOfLines={1} style={styles.hint}>
          <Text style={styles.keys}>{keys}</Text> {does}
        </Text>
      ))}
    </View>
  );
}

// Where the arrows move focus to from nowhere in the panel: what the sidebar's tab that shows lists,
// if it has tabs, or while it's hidden, the diff.
interface Resting {
  list: SidebarTab | undefined;
  hidden: boolean;
}

// Shows the keys that work with focus nowhere in the panel with the id that keys act on, in the
// panel's strip, while focus is there, the arrows' by which of the sidebar's tabs shows, and
// whether it's hidden, as it is once focus is there, and as it changes while it is.
function useRestingHints(id: string, hints: KeyHints, { list, hidden }: Resting): void {
  const owner = useId();
  const resting = useRef(false);

  // It also hides them as focus comes elsewhere, as no focus leaves a button that's then gone.
  useListener(id, "focusin", ({ target }, own) => {
    resting.current = atRest(target, own);

    if (resting.current) {
      hints.show(owner, hintsIn.nowhere({ list, hidden }, onMac()));
    } else {
      hints.hide(owner);
    }
  });
  useListener(id, "focusout", ({ target }, own) => {
    if (atRest(target, own)) {
      resting.current = false;
      hints.hide(owner);
    }
  });

  useEffect(() => {
    if (resting.current) {
      hints.show(owner, hintsIn.nowhere({ list, hidden }, onMac()));
    }
  }, [hints, owner, list, hidden]);
}

interface WithKeyStripProps {
  // The panel's id.
  panel: string;
  // What its buttons ask, and what the keys that act on what's compared have to act on.
  questions: Pick<Questions, "state" | "subscribe">;
  compares: Record<"picks" | "swaps" | "swapsBack" | "steps", boolean>;
  // Whether the sidebar is hidden, and has a tab for the branch's pull request.
  sidebarHidden: boolean;
  hasPull: boolean;
  theme: PluginTheme;
  // The panel's file list and diff, side by side.
  children: ReactNode;
}

const styles = StyleSheet.create({ columns: { flex: 1, flexDirection: "row" } });

// What the panel shows, over the strip of the keys that work where focus is in it, which the
// places in it show their hints with, while the settings say to show it.
export function WithKeyStrip({
  panel,
  questions,
  compares: { picks, swaps, swapsBack, steps },
  sidebarHidden,
  hasPull,
  theme,
  children,
}: WithKeyStripProps): ReactElement {
  const hints = useMemo(() => keyHints(), []);
  const shown = useContext(KeysShownContext);
  const list = useContext(ListShownContext);

  useRestingHints(panel, hints, { list, hidden: sidebarHidden });

  useEffect(() => {
    hints.having(tabsToShow({ list, hidden: sidebarHidden }, hasPull));
  }, [hints, list, sidebarHidden, hasPull]);

  useEffect(() => {
    hints.having({ picks, swaps, swapsBack, steps });
  }, [hints, picks, swaps, swapsBack, steps]);

  useEffect(() => {
    function tell(): void {
      hints.asking(questions.state().armed, keeping(onMac()));
    }

    tell();

    return questions.subscribe(tell);
  }, [hints, questions]);

  return (
    <KeyHintsContext value={hints}>
      <View style={styles.columns}>{children}</View>
      {shown ? <KeyStrip theme={theme} /> : null}
    </KeyHintsContext>
  );
}
