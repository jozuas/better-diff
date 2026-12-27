import type { PluginTheme } from "@getpaseo/plugin";
import { Markdown } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { FontSizesContext } from "./fonts";
import { withoutImages } from "./markdown";
import { whileShown } from "./shown";
import { rectOf } from "./web";

// How many lines of a text show while only its start does, and how tall each is, to the panel's font
// size.
const lines = 6;
const lineHeight = 1.5;

// How far above where a text is cut it starts to fade, in steps, each a view over it.
const steps = [0.25, 0.5, 0.75, 1] as const;

interface FadeProps {
  height: number;
  theme: PluginTheme;
}

// Over the end of a text that's cut, which it fades into what the text is on.
function Fade({ height, theme }: FadeProps): ReactElement {
  const styles = useMemo(
    () =>
      StyleSheet.create({
        fade: { position: "absolute", bottom: 0, left: 0, right: 0 },
        step: { height: height / steps.length, backgroundColor: theme.colors.surface1 },
      }),
    [theme, height],
  );

  return (
    <View pointerEvents="none" style={styles.fade}>
      {steps.map((opacity) => (
        <View key={opacity} style={[styles.step, { opacity }]} />
      ))}
    </View>
  );
}

interface FoldedTextProps {
  // As Markdown.
  text: string;
  // Whether only its start shows, where that isn't all of it.
  folded: boolean;
  // Hears whether its start isn't all of it, before the page shows it.
  onLong: (isLong: boolean) => void;
  theme: PluginTheme;
}

// A text written on GitHub, as Markdown, its images as links to them, or only its start, fading into
// what it's on where it's cut.
export function FoldedText({ text, folded, onLong, theme }: FoldedTextProps): ReactElement {
  const id = useId();
  const fonts = useContext(FontSizesContext);
  const most = Math.round(lines * lineHeight * fonts.text);
  // Whether it shows cut.
  const [isCut, setIsCut] = useState(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        text: { maxWidth: 760 },
        folded: { maxHeight: most, overflow: "hidden" },
      }),
    [most],
  );

  const onSize = whileShown(({ height }) => {
    setIsCut(folded && height > most);
    onLong(height > most);
  });

  useLayoutEffect(() => {
    onSize({ nativeEvent: { layout: rectOf(id) } });
  });

  return (
    <View style={[styles.text, folded && styles.folded]}>
      <View nativeID={id} onLayout={onSize}>
        <Markdown>{withoutImages(text)}</Markdown>
      </View>
      {isCut ? <Fade height={2 * fonts.text} theme={theme} /> : null}
    </View>
  );
}
