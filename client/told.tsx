import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useEffect, useMemo, useState } from "react";
import { Text } from "react-native";

import { FontSizesContext } from "./fonts";

// How many milliseconds apart it's told again.
const toldEvery = 30_000;

interface ToldProps {
  // What there is to say at the time, in milliseconds since 1970.
  say: (now: number) => string;
  theme: PluginTheme;
}

// What there is to say of when something was, which stays true as time passes.
export function Told({ say, theme }: ToldProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const [now, setNow] = useState(() => Date.now());

  const style = useMemo(
    () => ({ fontSize: fonts.small, color: theme.colors.foregroundMuted }),
    [theme, fonts],
  );

  useEffect(() => {
    const told = setInterval(() => {
      setNow(Date.now());
    }, toldEvery);

    return () => {
      clearInterval(told);
    };
  }, []);

  return (
    <Text selectable={false} style={style}>
      {say(now)}
    </Text>
  );
}
