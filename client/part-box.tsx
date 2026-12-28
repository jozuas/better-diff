import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useLayoutEffect } from "react";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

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
import type { OverviewKeys } from "./overview-keys";
import { SinceYoursContext } from "./since-review";
import { onMac, scrollIntoView, useInsetFocusRing } from "./web";

// What E does in a part of an overview, as it's called.
export interface More {
  label: string;
  onMore: () => void;
}

// What → does in the first part of a pull request's overview, while that says what's changed since the
// viewer's review.
function useOnSince(part: number): OverviewKeys["onSince"] {
  const since = useContext(SinceYoursContext);

  return part === 0 ? since?.onInto : undefined;
}

// What → does in a part of a pull request's overview, and O, which follows the link that's in what has the
// ID. Neither does anything in a commit's bar, which has no link.
function usePage(
  part: number,
  link: string | undefined,
): Pick<OverviewKeys, "onSince" | "onGitHub"> {
  const onSince = useOnSince(part);

  if (link === undefined) {
    return { onSince: undefined, onGitHub: undefined };
  }

  return {
    onSince,
    onGitHub: () => {
      followLink(link);
    },
  };
}

interface PartBoxProps {
  id: string;
  // Its index among the overview's parts.
  part: number;
  label: string;
  // What a screen reader says of it after that, if anything.
  described?: string;
  // Where its text doesn't all show, or needn't.
  more?: More | undefined;
  // The ID of what the link that O follows is in, of a part of a pull request's overview.
  link?: string;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

// Around a part of a pull request's overview, or a commit's bar, which keys move focus to from the first
// file's bar, and from the parts beside it, and which has keys of its own then.
export function PartBox({
  id,
  part,
  label,
  described,
  more,
  link,
  style,
  children,
}: PartBoxProps): ReactElement {
  const description = useId();
  const list = useContext(ListShownContext);
  const focus = useContext(KeyboardFocusContext);
  const { focused, handlers } = useBarFocus(id);
  const page = usePage(part, link);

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
      ...page,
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
      style={style}
      {...handlers}
    >
      <Hinted
        focused={focused}
        hints={() =>
          overviewHints(
            {
              more: more?.label,
              hasSince: page.onSince !== undefined,
              hasPage: page.onGitHub !== undefined,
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
