import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginTab } from "@getpaseo/plugin/client";
import { useRpc, useTabState } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useEffect, useMemo, useState } from "react";

import type { changesRpc } from "../shared/changes";
import { commitRpc, committedFilesRpc, comparisonRpc } from "../shared/comparison";
import { betweenRead, narrowingRead, selectedRead, selectionGone } from "./committed-files";
import {
  committedSince,
  comparedOf,
  firstCommitted,
  seenAnew,
  selectionOf,
  selectionToKeep,
  uncommittedOpen,
} from "./compared-model";
import type { Compared } from "./compared-model";
import { forgotten } from "./comparison";
import type { Comparison, Picked, SelectedCommit } from "./comparison";
import { toggled } from "./groups";
import type { Changes, Hidden, Open } from "./groups";
import { listedAnew, openedAfter } from "./opened";
import type { ListedOf } from "./opened";
import type { Picking } from "./picker";
import { narrowedOf } from "./selecting";
import type { Seen } from "./selecting";
import type { SidebarState } from "./sidebar";
import { keptOf, shownIn, startingTab, tabState } from "./tab-state";
import type { Narrowed, Selected } from "./tab-state";
import { useLatest } from "./web";

type Listed = RpcOutput<typeof changesRpc>;

// What a tab compares, as it keeps it, with what hears it change.
interface Comparing extends Picked {
  selected: Selected | undefined;
  onPicked: (picked: Picked) => void;
  // Selects COMMITS's heading in place of a commit its group no longer lists.
  onGone: () => void;
}

// The commit the tab keeps selected, as read, once the comparison is: null where none is, or its
// group no longer lists it, as where it can't be read, and undefined until it's read.
function useSelected(
  directory: string,
  comparison: Comparison | undefined,
  narrowed: Narrowed | undefined,
): SelectedCommit | null | undefined {
  const readCommit = useRpc(commitRpc);
  const input = selectedRead(comparison, narrowed);

  const read = useQuery({
    queryKey: [directory, "commit", JSON.stringify(input)],
    queryFn: async () => {
      if (input === undefined) {
        return null;
      }

      const { commit } = await readCommit({ directory, ...input });

      return commit;
    },
    enabled: comparison !== undefined,
  });

  return read.isError ? null : read.data;
}

// Tells the tab to forget a base or a head the repository no longer has, once the comparison is
// read of it, and a commit selected that its group no longer lists.
function useForgetting(
  comparison: Comparison | undefined,
  selected: SelectedCommit | null | undefined,
  comparing: Comparing,
): void {
  const latest = useLatest(comparing);

  useEffect(() => {
    const kept = forgotten(comparison, latest.current);

    if (kept !== undefined) {
      latest.current.onPicked(kept);
    }
  }, [latest, comparison]);

  useEffect(() => {
    if (selectionGone(selected, narrowedOf(latest.current.selected))) {
      latest.current.onGone();
    }
  }, [latest, selected]);
}

// The last of what was read, while more is being read.
function useLastRead<Read>(read: Read | undefined): Read | undefined {
  const [last, setLast] = useState<Read>();
  const now = read ?? last;

  if (now !== last) {
    setLast(now);
  }

  return now;
}

// What the tab compares, as read: the last of it all read together, while more is being read, so
// the sidebar and the view never show the files of one comparison with the commits of another.
// Tells the tab to forget a base or a head the repository no longer has, and a commit selected
// that its group no longer lists.
function useCompared(
  directory: string,
  changes: Listed | undefined,
  comparing: Comparing,
): [Compared | undefined, UseQueryResult<Comparison>] {
  const { base, head } = comparing;
  const narrowed = narrowedOf(comparing.selected);
  const readComparison = useRpc(comparisonRpc);
  const listFiles = useRpc(committedFilesRpc);

  const comparison = useQuery({
    queryKey: [directory, "comparison", base, head],
    queryFn: async () => {
      const read = await readComparison({ directory, base, head });

      return read;
    },
  });

  const selected = useSelected(directory, comparison.data, narrowed);
  const narrowing = useMemo(() => narrowingRead(narrowed, selected), [narrowed, selected]);
  const between = betweenRead(comparison.data, narrowing);

  const files = useQuery({
    queryKey: [directory, "committed files", JSON.stringify(between)],
    queryFn: async () => {
      if (between === undefined) {
        return [];
      }

      const listed = await listFiles({ directory, ...between });

      return listed.files;
    },
    enabled: narrowing !== undefined,
  });

  const read = useMemo(
    () =>
      comparedOf({
        changes,
        comparison: { isPending: comparison.isPending, data: comparison.data },
        narrowing,
        files: { isPending: files.isPending, data: files.data },
        selected: comparing.selected,
      }),
    [
      changes,
      comparison.isPending,
      comparison.data,
      narrowing,
      files.isPending,
      files.data,
      comparing.selected,
    ],
  );

  useForgetting(comparison.data, selected, comparing);

  return [useLastRead(read), comparison];
}

// What's open, from what the tab kept: once the changes are first listed, what's still open of it,
// or else the first file the sidebar lists, with what it hides hidden, and after that, moved on from
// the open file whenever the changes are listed again and its group no longer lists it, as after an
// action on it or an agent's change: past a hunk acted on, the next one is where it was. Once
// they're listed of another base or head than the tab compared, the first file the sidebar lists,
// as on opening Better Diff.
function useOpen(
  kept: Open | undefined,
  changes: Changes | undefined,
  hidden: Hidden,
  compared: string,
) {
  const [open, setOpen] = useState(kept);
  const [listed, setListed] = useState<ListedOf>();
  const next = listedAnew(changes, compared, listed);

  if (next !== undefined) {
    setListed(next);
    setOpen(openedAfter(open, listed, next, hidden));
  }

  return [open, setOpen] as const;
}

// What's selected in Commits, of what the tab keeps selected, once what it compares is read, as
// selecting it shows at once, while its committed files are read: kept once it's something else,
// as once a tab starts with something, or picks a head without uncommitted changes. `onSeen` hears
// the worktree each time it's seen otherwise than before, as HEAD moves, with what's selected.
function useSelection(
  kept: Selected | undefined,
  onKept: (selected: Selected) => void,
  compared: Compared | undefined,
  onSeen: (moved: { before: Seen | undefined; seen: Seen }, selected: Selected | undefined) => void,
): Selected | undefined {
  const [before, setBefore] = useState<Seen>();
  const selected = selectionOf(compared, kept);
  const keeping = selectionToKeep(compared, kept);
  const seen = seenAnew(compared, before);

  if (keeping !== undefined) {
    onKept(keeping);
  }

  if (seen !== undefined) {
    setBefore(seen);
    onSeen({ before, seen }, selected);
  }

  return selected;
}

// What the panel shows of a tab, and what the tab compares, as read.
export interface KeptPanelState {
  sidebar: SidebarState;
  compared: Compared | undefined;
  comparison: UseQueryResult<Comparison>;
}

// What the panel shows, with what changes it, as the tab kept it before Paseo reloaded, if it did,
// and kept in the tab whenever it changes, so that the tab shows it again once Paseo reloads: what
// the sidebar shows, and what the tab compares, as read. Selecting the uncommitted changes again
// opens what was open in them, as far as they still list it, or else the first file they list,
// and selecting something else in Commits opens all of what it shows. Once HEAD moves and leaves
// nothing uncommitted while the uncommitted changes are selected, as once an agent commits them
// all, COMMITS's heading is selected in their place, where the branch has commits, and the first
// committed file opens, as when a tab starts.
function useKeptState(tab: PluginTab, directory: string, changes: Listed | undefined) {
  const [kept, keep] = useTabState(tab, tabState, startingTab);
  const started = shownIn(kept);
  const [filter, setFilter] = useState(started.filter);
  const [collapsed, setCollapsed] = useState(started.collapsed);
  const [picked, setPicked] = useState<Picked>({ base: started.base, head: started.head });
  const [keptSelection, setKeptSelection] = useState(started.selected);
  const [sidebarTab, setSidebarTab] = useState(started.sidebarTab);
  const [fileListWidth, setFileListWidth] = useState(started.fileListWidth);
  const [picking, setPicking] = useState<Picking>();
  // What was open in the uncommitted changes once something else was selected.
  const [uncommitted, setUncommitted] = useState<Open>();
  const hidden = { filter, collapsed };

  const [compared, comparison] = useCompared(directory, changes, {
    ...picked,
    selected: keptSelection,
    onPicked: setPicked,
    onGone: () => {
      setKeptSelection("commits");
    },
  });

  const [open, setOpen] = useOpen(started.open, compared?.listing, hidden, JSON.stringify(picked));

  const selected = useSelection(keptSelection, setKeptSelection, compared, (moved, now) => {
    if (committedSince(compared, moved, now)) {
      setKeptSelection("commits");
      setOpen(firstCommitted(compared, hidden));
    }
  });

  // Selects the uncommitted changes, unless they are, opening what was open in them.
  function selectUncommitted(): void {
    if (selected !== "uncommitted") {
      setKeptSelection("uncommitted");
      setOpen(uncommittedOpen(compared, hidden, uncommitted));
    }
  }

  // Selects something committed, opening all of it, and holds what was open in the uncommitted
  // changes, while they were selected.
  function selectCommitted(next: Selected): void {
    if (selected === "uncommitted") {
      setUncommitted(open);
    }

    setKeptSelection(next);
    setOpen({ group: "committed" });
  }

  const latestKeep = useLatest(keep);

  useEffect(() => {
    latestKeep.current(
      keptOf({
        fileListWidth,
        open,
        collapsed,
        filter,
        ...picked,
        selected: keptSelection,
        sidebarTab,
      }),
    );
  }, [latestKeep, fileListWidth, open, collapsed, filter, picked, keptSelection, sidebarTab]);

  const sidebar: SidebarState = {
    open,
    onOpen: setOpen,
    filter,
    onFilter: setFilter,
    collapsed,
    onToggle: (group) => {
      setCollapsed((current) => toggled(current, group));
    },
    width: fileListWidth,
    onWidth: setFileListWidth,
    selected,
    onSelect: (next) => {
      if (next === "uncommitted") {
        selectUncommitted();
      } else {
        selectCommitted(next);
      }
    },
    onOpenUncommitted: (file) => {
      setKeptSelection("uncommitted");
      setOpen(file);
    },
    sidebarTab,
    onSidebarTab: setSidebarTab,
    picked,
    onPick: setPicked,
    picking,
    onPicking: setPicking,
  };

  return { sidebar, compared, comparison };
}

interface KeptPanelProps {
  tab: PluginTab;
  // The worktree's.
  directory: string;
  // The worktree's changes, once they're listed.
  changes: Listed | undefined;
  children: (kept: KeptPanelState) => ReactElement;
}

// What the panel shows of its tab, as the tab kept it, and keeps it, and what the tab compares, as
// read, for what's rendered with them.
export function KeptPanel({ tab, directory, changes, children }: KeptPanelProps): ReactElement {
  return <>{children(useKeptState(tab, directory, changes))}</>;
}
