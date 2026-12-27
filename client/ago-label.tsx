import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";

import { agoLabel, agoWithin } from "./ago";
import { Told } from "./told";

interface AgoProps {
  // When it was, in milliseconds since 1970.
  since: number;
  // Whether it's told within a sentence.
  isWithin?: boolean;
  theme: PluginTheme;
}

// How long ago something was, which stays true as time passes.
export function Ago({ since, isWithin = false, theme }: AgoProps): ReactElement {
  const said = isWithin ? agoWithin : agoLabel;

  return <Told say={(now) => said(now - since)} theme={theme} />;
}
