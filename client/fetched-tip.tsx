import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { fetchedRpc } from "../shared/comparison";
import type { Compared } from "../shared/comparison";
import { fetchedQuery, fetchedText } from "./fetched";
import { WholeTip } from "./shortcut-tip";

interface FetchedTipProps {
  directory: string;
  // The name, whole, with the key that opens its picker.
  text: string;
  // The base, for its name's tip, and none for the head's.
  base: Compared | null;
  // Whether the pointer is over the name, and not pressing it.
  resting: boolean;
  style: StyleProp<ViewStyle>;
  theme: PluginTheme;
}

// What one of the two names says once the pointer rests on it: the name, whole, and under the
// base's, when it was last fetched, as far as that's known.
export function FetchedTip({
  directory,
  text,
  base,
  resting,
  style,
  theme,
}: FetchedTipProps): ReactElement {
  const { data } = useQuery(fetchedQuery(directory, base, resting, useRpc(fetchedRpc)));

  return (
    <WholeTip
      text={text}
      detail={data && fetchedText(data)}
      resting={resting}
      style={style}
      theme={theme}
    />
  );
}
