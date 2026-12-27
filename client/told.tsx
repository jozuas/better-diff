import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";
import { Text } from "react-native";

import { FontSizesContext } from "./fonts";
import { EachMinute } from "./minutes";

interface ToldProps {
  // What there is to say at the time, in milliseconds since 1970.
  say: (now: number) => string;
  theme: PluginTheme;
}

// What there is to say of when something was, which stays true as time passes.
export function Told({ say, theme }: ToldProps): ReactElement {
  const fonts = useContext(FontSizesContext);

  const style = useMemo(
    () => ({ fontSize: fonts.small, color: theme.colors.foregroundMuted }),
    [theme, fonts],
  );

  return (
    <EachMinute>
      {(now) => (
        <Text selectable={false} style={style}>
          {say(now)}
        </Text>
      )}
    </EachMinute>
  );
}
