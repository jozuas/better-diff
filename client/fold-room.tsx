import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Folded } from "./bar-commands";
import { FontSizesContext } from "./fonts";
import { ShowDiffButton } from "./show-diff-button";
import { whileShown } from "./shown";

const styles = StyleSheet.create({
  room: { flexGrow: 1 },
  button: { position: "absolute", right: 0 },
});

interface FoldRoomProps {
  folded: Folded | undefined;
  theme: PluginTheme;
}

// Where a file's bar has what shows its diff, or hides it, while its view shows only the bar: room for
// it without its words, which is there before too, so that no bar grows as its file's marked as
// reviewed, and with them where the bar has more to spare.
export function FoldRoom({ folded, theme }: FoldRoomProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);

  // More than "Show diff" takes, in any of Paseo's fonts.
  const words = 6 * fonts.small + 2 * fonts.buttonPadding;

  return (
    <View
      style={[styles.room, { width: fonts.button, height: fonts.button }]}
      onLayout={whileShown(({ width }) => {
        setRoom(width);
      })}
    >
      {folded === undefined ? null : (
        <View style={styles.button}>
          <ShowDiffButton
            shown={folded.shown}
            isBrief={room < words}
            onPress={folded.onToggle}
            theme={theme}
          />
        </View>
      )}
    </View>
  );
}
