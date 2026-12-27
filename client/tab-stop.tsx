import type { ReactElement, ReactNode } from "react";
import { useContext, useId } from "react";
import { View } from "react-native";

import { useBarFocus } from "./bar-focus";
import { SubmitHintsContext } from "./hint-store";
import { Hinted } from "./key-strip";
import { hintsInReview } from "./review-hints";
import type { Pressed } from "./review-hints";
import { TabStopsContext } from "./tab-stops";
import { onMac } from "./web";

interface TabStopProps extends Pick<Pressed, "does">, Partial<Omit<Pressed, "does">> {
  children: ReactNode;
}

// A button of the review, or a link in it, which Tab reaches.
export function TabStop({
  does,
  leaves = "Close",
  movesUp = false,
  children,
}: TabStopProps): ReactElement {
  const id = useId();
  const { focused, handlers } = useBarFocus(id);
  const submits = useContext(SubmitHintsContext);

  return (
    <TabStopsContext value>
      <View nativeID={id} {...handlers}>
        <Hinted
          focused={focused}
          hints={() => hintsInReview.button({ does, leaves, movesUp }, submits, onMac())}
        />
        {children}
      </View>
    </TabStopsContext>
  );
}
