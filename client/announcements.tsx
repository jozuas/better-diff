import type { ReactElement, ReactNode } from "react";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { StyleSheet, Text, View } from "react-native";

import { announcer, AnnouncerContext } from "./announcer";

const styles = StyleSheet.create({
  unseen: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
  undrawn: { display: "none" },
});

// Where a screen reader reads out what's said in the panel, or in its review, while that's open, and
// nothing shows.
export function Announcements(): ReactElement {
  const { open, saidIn, subscribe } = useContext(AnnouncerContext);
  const region = useId();
  const said = useSyncExternalStore(subscribe, () => saidIn(region));

  useLayoutEffect(() => open(region), [open, region]);

  return (
    <View accessibilityLiveRegion="polite" pointerEvents="none" style={styles.unseen}>
      {said.map(({ id, text }) => (
        <Text key={id} selectable={false}>
          {text}
        </Text>
      ))}
    </View>
  );
}

interface AnnouncingProps {
  children: ReactNode;
}

// Has what's said in the panel read out.
export function Announcing({ children }: AnnouncingProps): ReactElement {
  const own = useMemo(() => announcer(), []);

  return (
    <AnnouncerContext value={own}>
      {children}
      <Announcements />
    </AnnouncerContext>
  );
}

interface AskedProps {
  asks: boolean;
  question: string;
}

// Has what a button asks before it does what it does read out, as it asks it.
export function Asked({ asks, question }: AskedProps): null {
  const { say } = useContext(AnnouncerContext);

  useEffect(() => {
    if (asks) {
      say(question);
    }
  }, [asks, question, say]);

  return null;
}

interface DescriptionProps {
  // What's described by it has the same as its `aria-describedby`.
  id: string;
  children: string | undefined;
}

// What a screen reader says of something after its name, where there's anything to, and nothing shows.
export function Description({ id, children }: DescriptionProps): ReactElement | null {
  return children === undefined ? null : (
    <Text nativeID={id} selectable={false} style={styles.undrawn}>
      {children}
    </Text>
  );
}
