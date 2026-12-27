import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { chordOf } from "./keymap";
import { ShortcutTip } from "./shortcut-tip";
import { shortcutText } from "./shortcuts";
import { onMac } from "./web";

interface GitHubLinkProps {
  // The ID of the element it's in, by which its key follows it.
  id: string;
  href: string;
  // What it's called, and whether it shows as an arrow alone, as among other icons.
  label: string;
  bare?: boolean;
  theme: PluginTheme;
}

// Opens a page of the pull request on GitHub, at the end of the row it's in, as its key does, which shows
// under it once the pointer rests on it.
export function GitHubLink({
  id,
  href,
  label,
  bare = false,
  theme,
}: GitHubLinkProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const [resting, setResting] = useState(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        link: { marginLeft: "auto" },
        text: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        // What's pressed with the arrow, as tall as the icons beside it.
        beside: { width: 4, height: fonts.button },
      }),
    [theme, fonts],
  );

  return (
    <View
      nativeID={id}
      style={styles.link}
      onPointerEnter={() => {
        setResting(true);
      }}
      onPointerLeave={() => {
        setResting(false);
      }}
    >
      <ExternalLink href={href} accessibilityLabel={label}>
        {bare ? <View style={styles.beside} /> : <Text style={styles.text}>GitHub</Text>}
      </ExternalLink>
      <ShortcutTip
        shortcut={shortcutText(chordOf("thread", "onGitHub", onMac()), onMac())}
        resting={resting}
        theme={theme}
      />
    </View>
  );
}
