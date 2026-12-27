import type { ReactElement } from "react";
import { StyleSheet, Text } from "react-native";

const styles = StyleSheet.create({
  unseen: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
});

interface AnnouncedProps {
  children: string;
}

// What a screen reader reads out each time it changes, and nothing shows.
export function Announced({ children }: AnnouncedProps): ReactElement {
  return (
    <Text accessibilityLiveRegion="polite" selectable={false} style={styles.unseen}>
      {children}
    </Text>
  );
}
