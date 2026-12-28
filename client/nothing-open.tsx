import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo, useSyncExternalStore } from "react";
import { StyleSheet, Text } from "react-native";

import type { Controls } from "./actions";
import { FontSizesContext } from "./fonts";
import { ButtonRoomContext } from "./sidebar-look";
import { useSettledFocus } from "./web";

interface HintProps {
  text: string;
  theme: PluginTheme;
}

// What shows in place of a diff.
export function Hint({ text, theme }: HintProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const room = useContext(ButtonRoomContext);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        hint: {
          padding: 16,
          paddingLeft: 16 + room,
          fontSize: fonts.text,
          color: theme.colors.foregroundMuted,
        },
      }),
    [theme, fonts, room],
  );

  return <Text style={styles.hint}>{text}</Text>;
}

interface NothingOpenProps extends HintProps {
  controls: Controls;
}

// What shows while nothing is open, as once an action on the last of the changes has left none.
export function NothingOpen({ controls, ...hint }: NothingOpenProps): ReactElement {
  useSettledFocus(
    useSyncExternalStore(controls.subscribe, () => controls.state().busy),
    true,
  );

  return <Hint {...hint} />;
}
