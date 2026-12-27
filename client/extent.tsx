import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";

interface ExtentProps {
  // Whether anything's to be heard: each one that hears costs its row a measurement.
  heard: boolean;
  onWidth: (width: number) => void;
}

// Fills what it's in, and tells how wide that is, at first and as it changes. The pointer passes through it
// to what it's in, which wouldn't hear the pointer leave from over it, once it goes as the pointer does.
export function Extent({ heard, onWidth }: ExtentProps): ReactElement | null {
  return heard ? (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) => {
        onWidth(layout.width);
      }}
    />
  ) : null;
}
