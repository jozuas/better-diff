import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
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
        tabs: { flexDirection: "row", gap: 4, marginHorizontal: 8, marginTop: 8 },
        // Half the sidebar's width each.
        tab: { flexGrow: 1, flexBasis: 0, minWidth: 0, borderRadius: 6 },
        face: {
          minHeight: fonts.button,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          paddingHorizontal: 6,
          borderRadius: 6,
          overflow: "hidden",
        },
        // As the open file's row is.
        shown: { backgroundColor: theme.colors.surface2 },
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

// One of the tabs, named, which shows what it lists, with the key that shows it once the pointer
// rests on it.
function Tab({ tab, shown, dot, onShow, styles, theme }: TabProps): ReactElement {
  return (
    <Hoverable
      accessibilityRole="tab"
      accessibilityLabel={tabLabel(tab, dot)}
      aria-selected={shown}
      style={[styles.tab, shown && styles.shown]}
      onPress={onShow}
    >
      {({ hovered, pressed }) => (
        <View style={styles.face}>
          <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} />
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

// The sidebar's tabs, Files and Commits, across it under the bar, each half its width, the one that
// shows highlighted as the open file's row is, while it has them. While there are uncommitted
// changes Files doesn't list, Commits has a dot after its name, in the accent colour, so that work
// an agent goes on with isn't missed while what's committed is read.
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
      {(["files", "commits"] as const).map((each) => (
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
