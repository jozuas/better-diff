import type { ReactElement, ReactNode } from "react";
import { useContext, useId } from "react";
import { View } from "react-native";

import { useBarFocus } from "./bar-focus";
import { InReviewContext } from "./hint-store";
import { Hinted } from "./key-strip";
import { hintsInReview } from "./review-hints";
import type { Pressed } from "./review-hints";
import { TabStopsContext } from "./tab-stops";
import { onMac } from "./web";

interface TabStopProps extends Pressed {
  children: ReactNode;
}

// A button of the review, or a link in it, which Tab reaches.
export function TabStop({ does, leaves, among, children }: TabStopProps): ReactElement {
  const id = useId();
  const { focused, handlers } = useBarFocus(id);
  const review = useContext(InReviewContext);

  return (
    <TabStopsContext value>
      <View nativeID={id} {...handlers}>
        <Hinted
          focused={focused}
          hints={() => hintsInReview.button({ does, leaves, among }, review, onMac())}
        />
        {children}
      </View>
    </TabStopsContext>
  );
}
