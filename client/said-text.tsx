import type { ReactElement } from "react";
import { Text } from "react-native";
import type { StyleProp, TextStyle } from "react-native";

import { monospace } from "./diff-styles";
import { paseoMonospace } from "./listed-styles";
import { saidParts } from "./said-words";

interface SaidTextProps {
  said: string;
  style: StyleProp<TextStyle>;
}

// What's said, with the commands in it in a monospace font.
export function SaidText({ said, style }: SaidTextProps): ReactElement {
  return (
    <Text selectable style={style}>
      {saidParts(said).map(({ at, text, isCommand }) =>
        isCommand ? (
          <Text key={at} dataSet={paseoMonospace} style={{ fontFamily: monospace }}>
            {text}
          </Text>
        ) : (
          text
        ),
      )}
    </Text>
  );
}
