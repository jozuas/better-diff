import type { RpcOutput } from "@getpaseo/plugin";

import type { Compared, commitRpc, comparisonRpc } from "../shared/comparison";
import { worktreeGroups } from "./groups";
import type { GroupName } from "./groups";
import type { CompareTargets } from "./panel-keys";

export type Comparison = RpcOutput<typeof comparisonRpc>;

// A commit selected in a commits' group, as read with its message and its first parent.
export type SelectedCommit = NonNullable<RpcOutput<typeof commitRpc>["commit"]>;

// The head compared: the one picked, or else the worktree's HEAD.
export function headOf({ head, worktree }: Comparison): Compared {
  return head ?? worktree;
}

// What a tab keeps of one of the two compared: a branch's full name, or a commit's hash.
function pickOf({ ref, commit }: Compared): string | null {
  return ref ?? commit;
}

// What a tab picked of the two.
export interface Picked {
  base: string | null;
  head: string | null;
}

// What the tab keeps picked once the comparison is read: neither a base nor a head the repository
// no longer has, nor the branch checked out as the head, which is the worktree.
function pickedIn({ head, base, basePicked }: Comparison): Picked {
  return {
    base: basePicked && base !== null ? pickOf(base) : null,
    head: head === null ? null : pickOf(head),
  };
}

// What's picked once the two are swapped, so the base's changes since the head left it show as the
// comparison's own: none without a base to swap with.
export function swapped(comparison: Comparison): Picked | undefined {
  const { base } = comparison;

  return base === null ? undefined : { base: pickOf(headOf(comparison)), head: pickOf(base) };
}

// The groups of files the sidebar has: the worktree's while the head is the worktree, and the
// committed files while the head has a commit, and so something to compare.
export function shownGroups(comparison: Comparison): GroupName[] {
  return [
    ...(comparison.head === null ? worktreeGroups : []),
    ...(headOf(comparison).commit === null ? [] : (["committed"] as const)),
  ];
}

// What the bar at the top of the sidebar names: the head, by its branch or its commit's short hash,
// and the base, unless there's nothing to compare, as while HEAD has no commit, and whether the two
// have no common history.
export interface BarNames {
  base: string | undefined;
  head: string;
  unrelated: boolean;
}

export function barNames(comparison: Comparison): BarNames {
  const { base, mergeBase } = comparison;
  const head = headOf(comparison);

  if (head.commit === null) {
    return { base: undefined, head: head.name, unrelated: false };
  }

  return {
    base: base?.name ?? "No base",
    head: head.name,
    unrelated: base !== null && mergeBase === null,
  };
}

// What keys anywhere in the panel do to what's compared, once the comparison is read: a picker
// opens while there's something to compare, and the two swap while there's a base to swap with.
export function compareTargets(
  comparison: Comparison | undefined,
  onPicking: (picking: "base" | "head") => void,
  onPick: (picked: Picked) => void,
): CompareTargets {
  const comparable = comparison !== undefined && headOf(comparison).commit !== null;
  const swap = comparable ? swapped(comparison) : undefined;

  return {
    pick: (picking) => {
      if (comparable) {
        onPicking(picking);
      }

      return comparable;
    },
    swap: () => {
      if (swap !== undefined) {
        onPick(swap);
      }

      return swap !== undefined;
    },
  };
}

// What the tab is to keep picked in place of what it does, once the comparison is read of it, if
// that's something else: without a base or a head the repository no longer has.
export function forgotten(comparison: Comparison | undefined, picked: Picked): Picked | undefined {
  const kept = comparison === undefined ? picked : pickedIn(comparison);

  return kept.base === picked.base && kept.head === picked.head ? undefined : kept;
}
