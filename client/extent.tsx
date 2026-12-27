import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";

interface ExtentProps {
  // Whether anything's to be heard: each one that hears costs its row a measurement.
  heard: boolean;
  onWidth: (width: number) => void;
}

// Fills what it's in, and tells how wide that is, at first and as it changes.
export function Extent({ heard, onWidth }: ExtentProps): ReactElement | null {
  return heard ? (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) => {
        onWidth(layout.width);
      }}
    />
  ) : null;
}
