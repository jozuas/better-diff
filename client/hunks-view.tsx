import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useEffect } from "react";
import { View } from "react-native";

import { restingView } from "./keyboard";
import { SelectionBarLayer } from "./selection-bar";
import { ShowBoxContext } from "./show-box";
import type { UnderLine } from "./show-box";
import { stopScrollAnchoring } from "./web";

interface HunksViewProps {
  // The id of the view they show in.
  view: string;
  // Whether they scroll in it on their own, as its only diff does.
  scrolls: boolean;
  // Which of what's shown are bars, which stay at the view's top while they scroll on their own.
  bars: number[];
  // Shows what's under a line.
  onBox: (shown: UnderLine) => void;
  theme: PluginTheme;
  children: readonly ReactElement[];
}

// A diff's hunks where they show: scrolling in the view, or among its other diffs.
export function HunksView({
  view,
  scrolls,
  bars,
  onBox,
  theme,
  children,
}: HunksViewProps): ReactElement {
  useEffect(() => {
    if (scrolls) {
      stopScrollAnchoring(view);
    }
  }, [scrolls, view]);

  return (
    <ShowBoxContext value={onBox}>
      {scrolls ? (
        <SelectionBarLayer theme={theme}>
          {(layer) => (
            <ScrollView {...restingView} nativeID={view} stickyHeaderIndices={bars}>
              {[...children, layer]}
            </ScrollView>
          )}
        </SelectionBarLayer>
      ) : (
        <View>{children}</View>
      )}
    </ShowBoxContext>
  );
}
