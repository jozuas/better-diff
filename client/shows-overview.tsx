import type { ReactElement, ReactNode } from "react";
import { useContext, useMemo } from "react";

import { KeyboardFocusContext } from "./focus";
import { ShowsOverviewContext } from "./pull-context";
import type { Selected } from "./tab-state";
import { useLatest } from "./web";

interface ShowsOverviewProps {
  // Selects what's given in Commits.
  onSelect: (selected: Selected) => void;
  children: ReactNode;
}

// Has what's in it able to show the pull request's overview, from its top, over the diffs of all the
// branch's commits.
export function ShowsOverview({ onSelect, children }: ShowsOverviewProps): ReactElement {
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(onSelect);

  const show = useMemo(
    () => () => {
      latest.current("commits");
      focus.showTop({ group: "committed", shows: "commits" });
    },
    [latest, focus],
  );

  return <ShowsOverviewContext value={show}>{children}</ShowsOverviewContext>;
}
