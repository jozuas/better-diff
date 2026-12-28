import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useLayoutEffect } from "react";
import { View } from "react-native";

import { Description } from "./announcements";
import { useBarFocus } from "./bar-focus";
import { KeyboardFocusContext } from "./focus";
import { focusInPlace } from "./focus-return";
import { overDiffs } from "./focus-stops";
import { followLink } from "./follow-link";
import { ListShownContext } from "./hint-store";
import { focusInSight } from "./in-sight";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import { partMark } from "./marked";
import { overviewHints } from "./overview-hints";
import { overviewCommand } from "./overview-keys";
import { useOverviewStyles } from "./overview-styles";
import { SinceYoursContext } from "./since-review";
import { onMac, scrollIntoView, useInsetFocusRing } from "./web";

// What E does in a part of an overview, as it's called.
export interface More {
  label: string;
  onMore: () => void;
}

interface PartBoxProps {
  id: string;
  // Its index among the overview's parts.
  part: number;
  label: string;
  // What a screen reader says of it after that.
  described: string;
  // Where its text doesn't all show, or needn't.
  more: More | undefined;
  // The ID of what the link that O follows is in.
  link: string;
  theme: PluginTheme;
  children: ReactNode;
}

// Around a part of a pull request's overview, which keys move focus to from the first file's bar, and
// from the parts beside it, and which has keys of its own then.
export function PartBox({
  id,
  part,
  label,
  described,
  more,
  link,
  theme,
  children,
}: PartBoxProps): ReactElement {
  const styles = useOverviewStyles(theme);
  const description = useId();
  const list = useContext(ListShownContext);
  const focus = useContext(KeyboardFocusContext);
  const { focused, handlers } = useBarFocus(id);
  const said = useContext(SinceYoursContext);
  const since = part === 0 ? said : undefined;

  useLayoutEffect(
    () =>
      focus.addStop({
        at: [overDiffs, part],
        focus: () => {
          focusInPlace(id);
        },
        show: () => {
          scrollIntoView(id);
        },
        focusInSight: () => focusInSight(id),
      }),
    [focus, part, id],
  );

  useInsetFocusRing(id);
  useCommands(id, "overview", (command) =>
    overviewCommand(command, {
      part,
      focus,
      onMore: more?.onMore,
      onSince: since?.onInto,
      onGitHub: () => {
        followLink(link);
      },
    }),
  );

  return (
    <View
      nativeID={id}
      dataSet={partMark}
      tabIndex={-1}
      role="group"
      accessibilityLabel={label}
      aria-describedby={description}
      style={styles.part}
      {...handlers}
    >
      <Hinted
        focused={focused}
        hints={() =>
          overviewHints(
            {
              more: more?.label,
              hasSince: since !== undefined,
              list,
              moves: focus.leadsOn([overDiffs, part], "bar"),
              files: focus.leadsOn([overDiffs, part], "file"),
            },
            onMac(),
          )
        }
      />
      {children}
      <Description id={description}>{described}</Description>
    </View>
  );
}
