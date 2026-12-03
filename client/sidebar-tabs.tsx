import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
import { restMark } from "./key-events";
import { chordOf } from "./keymap";
import { tabLabel, tabNames } from "./selecting";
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
  shown: boolean;
  // Whether a dot follows its name.
  dot: boolean;
  onShow: () => void;
  styles: Styles;
  theme: PluginTheme;
}

// One of the tabs, named, which shows what it lists, tinted while the pointer is over it, unless it
// shows, with the key that shows it once the pointer rests on it.
function Tab({ tab, shown, dot, onShow, styles, theme }: TabProps): ReactElement {
  return (
    <Hoverable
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
            shortcut={shortcutText(chordOf("panel", tab, onMac()), onMac())}
            resting={hovered && !pressed}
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
  onTab: (tab: SidebarTab) => void;
  // Whether there are uncommitted changes that Files doesn't list, as while something else is
  // selected in Commits.
  unlisted: boolean;
  theme: PluginTheme;
}

// The sidebar's tabs, Commits and then Files, at its top, as an editor's tabs are, while it has them: in a
// bar of their own, filled as a file's bar is, with a line under it, each as wide as its name, with
// a line after it. The one that shows is in the sidebar's own background, with no line under it, so
// it's open to what it lists. While there are uncommitted changes Files doesn't list, Commits has a
// dot after its name, in the accent colour, so that work an agent goes on with isn't missed while
// what's committed is read.
export function SidebarTabs({
  tab,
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
          shown={each === tab}
          dot={each === "commits" && unlisted}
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
