import type { ReactElement } from "react";
import { useLayoutEffect, useRef, useState } from "react";
import type { PressableProps, View } from "react-native";

import { Hoverable } from "./hoverable";
import type { Hint } from "./key-hints";
import { Hinted } from "./key-strip";
import type { PullFocus } from "./pull-focus";
import type { PullPlace } from "./thread-sections";
import { useInsetFocusRing } from "./web";

interface PullItemProps extends Pick<
  PressableProps,
  "accessibilityState" | "aria-expanded" | "style" | "onPress"
> {
  // Its ID, by which its keys are heard.
  id: string;
  // Where focus on it is.
  place: PullPlace;
  focus: PullFocus;
  // What it's called, and what its keys do.
  label: string;
  hints: () => Hint[];
  // The ID of what else is said of it, if there's anything.
  "aria-describedby"?: string | undefined;
  // What it shows, given whether the pointer's over it, and whether it's pressed.
  children: (pointer: { hovered: boolean; pressed: boolean }) => ReactElement;
}

// What the pull request's tab lists that keys move focus to, which presses.
export function PullItem({
  id,
  place,
  focus,
  label,
  hints,
  children,
  ...pressable
}: PullItemProps): ReactElement {
  const element = useRef<View>(null);
  const [focused, setFocused] = useState(false);

  useInsetFocusRing(id);
  useLayoutEffect(
    () =>
      focus.add(place, {
        focus: () => {
          element.current?.focus();
        },
      }),
    [focus, place],
  );

  return (
    <>
      <Hinted focused={focused} hints={hints} />
      <Hoverable
        ref={element}
        nativeID={id}
        accessibilityRole="button"
        accessibilityLabel={label}
        onFocus={() => {
          setFocused(true);
          focus.reached(place);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        {...pressable}
      >
        {children}
      </Hoverable>
    </>
  );
}
