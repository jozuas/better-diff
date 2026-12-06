import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, RefObject } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
import { restMark } from "./key-events";
import { chordOf } from "./keymap";
import { tabDot, tabLabel, tabNames, tabTip } from "./selecting";
import { ShortcutTip } from "./shortcut-tip";
import { shortcutText } from "./shortcuts";
import type { SidebarTab } from "./tab-state";
import { onMac } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        // As tall as a file's bar in the diff beside it, and filled as it is. Over what follows it,
        // so the tabs' keys show over that.
        tabs: {
          zIndex: 1,
          flexDirection: "row",
          minHeight: fonts.button + 12,
          backgroundColor: theme.colors.surface2,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        },
        // Over the line under the bar, so the one that shows has none under it.
        tab: {
          flexShrink: 1,
          minWidth: 0,
          marginBottom: -1,
          borderRightWidth: 1,
          borderRightColor: theme.colors.border,
        },
        face: {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 12,
        },
        // As what it lists is.
        shown: { backgroundColor: theme.colors.surface0 },
        name: { fontSize: fonts.text, fontWeight: "600", color: theme.colors.foregroundMuted },
        shownName: { color: theme.colors.foreground },
        dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.accent },
        // From the tab's left edge, as the tabs are at the sidebar's left, which would cut off a
        // tip that showed from the tab's right.
        tip: { left: 0, right: "auto" },
      }),
    [theme, fonts],
  );
}

type Styles = ReturnType<typeof useStyles>;

interface TabNameProps {
  name: string;
  shown: boolean;
  dot: boolean;
  styles: Styles;
}

// A tab's name, brighter while it shows, and the dot after it, while it has one.
function TabName({ name, shown, dot, styles }: TabNameProps): ReactElement {
  return (
    <>
      <Text selectable={false} numberOfLines={1} style={[styles.name, shown && styles.shownName]}>
        {name}
      </Text>
      {dot ? <View style={styles.dot} /> : null}
    </>
  );
}

interface TabProps {
  tab: SidebarTab;
  // What moves focus to it, while it shows.
  tabRef: RefObject<View | null> | undefined;
  shown: boolean;
  // Whether a dot follows its name.
  dot: boolean;
  onShow: () => void;
  styles: Styles;
  theme: PluginTheme;
}

// One of the tabs, named, which shows what it lists, and unless it shows, tinted while the pointer
// is over it, with the key that shows it, and what its dot tells, once the pointer rests on it.
function Tab({ tab, tabRef, shown, dot, onShow, styles, theme }: TabProps): ReactElement {
  return (
    <Hoverable
      ref={tabRef}
      dataSet={restMark}
      accessibilityRole="tab"
      accessibilityLabel={tabLabel(tab, dot)}
      aria-selected={shown}
      style={[styles.tab, shown && styles.shown]}
      onPress={onShow}
    >
      {({ hovered, pressed }) => (
        <View style={styles.face}>
          {shown ? null : (
            <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} />
          )}
          <TabName name={tabNames[tab]} shown={shown} dot={dot} styles={styles} />
          <ShortcutTip
            shortcut={tabTip(shortcutText(chordOf("panel", tab, onMac()), onMac()), dot, shown)}
            resting={hovered && !pressed}
            style={styles.tip}
            theme={theme}
          />
        </View>
      )}
    </Hoverable>
  );
}

interface SidebarTabsProps {
  // The one that shows, while the sidebar has them, and what shows the other.
  tab: SidebarTab | undefined;
  // What moves focus to the one that shows, where keys reach the panel as they do with focus
  // nowhere in it that they act on.
  shownRef: RefObject<View | null>;
  onTab: (tab: SidebarTab) => void;
  // Whether there are uncommitted changes that Files doesn't list, as while something else is
  // selected in Commits.
  unlisted: boolean;
  theme: PluginTheme;
}

// The sidebar's tabs, Commits and then Files, at its top, as an editor's tabs are, while it has them: in a
// bar of their own, filled as a file's bar is, with a line under it, each as wide as its name, with
// a line after it. The one that shows is in the sidebar's own background, with no line under it, so
// it's open to what it lists. While Files shows and there are uncommitted changes it doesn't list,
// Commits has a dot after its name, in the accent colour, so that work an agent goes on with isn't
// missed while what's committed is read.
export function SidebarTabs({
  tab,
  shownRef,
  onTab,
  unlisted,
  theme,
}: SidebarTabsProps): ReactElement | null {
  const styles = useStyles(theme);

  if (tab === undefined) {
    return null;
  }

  return (
    <View accessibilityRole="tablist" accessibilityLabel="Sidebar" style={styles.tabs}>
      {(["commits", "files"] as const).map((each) => (
        <Tab
          key={each}
          tab={each}
          tabRef={each === tab ? shownRef : undefined}
          shown={each === tab}
          dot={tabDot(each, tab, unlisted)}
          onShow={() => {
            onTab(each);
          }}
          styles={styles}
          theme={theme}
        />
      ))}
    </View>
  );
}
