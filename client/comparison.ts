import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type {
  Compared,
  PullCommits,
  commitRpc,
  comparisonRpc,
  rangeRpc,
} from "../shared/comparison";
import type { Bases } from "../shared/kept-base";
import type { PullRequest } from "../shared/pull-request";
import type { CompareTargets } from "./panel-keys";
import { commitsOf } from "./refresh";

export type Comparison = RpcOutput<typeof comparisonRpc>;

// A commit selected in a commits' group, as read with its message and its first parent.
export type SelectedCommit = NonNullable<RpcOutput<typeof commitRpc>["commit"]>;

// A range of commits selected in one, as read with its commits, and its older end's first parent.
export type SelectedRange = NonNullable<RpcOutput<typeof rangeRpc>["range"]>;

// The head compared: the one picked, or else the worktree's HEAD.
export function headOf({ head, worktree }: Comparison): Compared {
  return head ?? worktree;
}

// What a tab picked of the two.
export type Picked = Comparison["picked"];

// Reads a comparison, as the RPC does.
type ReadComparison = (input: RpcInput<typeof comparisonRpc>) => Promise<Comparison>;

// The query of a comparison, as TanStack Query takes it.
interface ComparisonQuery {
  queryKey: string[];
  queryFn: () => Promise<Comparison>;
  enabled: boolean;
}

// What the default base is worked out by: the bases the workspace keeps, its pull request, if it has
// one, or undefined until it's been asked for, and where that is on GitHub, once that's been read, and
// whether it's merged there.
export interface GivenBases {
  bases: Bases;
  pullRequest: PullRequest | null | undefined;
  pullAt: { commits: PullCommits; isMerged: boolean } | undefined;
}

type BasesInput = Pick<RpcInput<typeof comparisonRpc>, "bases" | "pullRequest" | "pullCommits">;

// The same, as the server's given it: as without a pull request until that's been asked for.
export function basesInput({ bases, pullRequest, pullAt }: GivenBases): BasesInput {
  return {
    bases,
    pullRequest: pullRequest ?? null,
    pullCommits: pullAt?.commits ?? null,
  };
}

// What tells apart what the default base is worked out by, for a query that reads it: where the pull
// request's base is on GitHub, and its branch only once it's merged, as until then that says nothing of
// the base, and moves as people push.
export function basesKey({ bases, pullRequest, pullAt }: GivenBases): string {
  return JSON.stringify([
    bases,
    pullRequest,
    pullAt?.commits.base,
    pullAt?.isMerged === true && pullAt.commits.head,
  ]);
}

// The query of the comparison of what a tab picked, by what the default base is worked out by:
// another once either is, and of the directory's commits, as every query that's read again as those
// change is. It waits until the pull request has been asked for, so that it isn't read of another
// base first.
export function comparisonQuery(
  directory: string,
  { base, head, ...given }: Picked & GivenBases,
  read: ReadComparison,
): ComparisonQuery {
  return {
    queryKey: [...commitsOf(directory), "comparison", base, head, basesKey(given)],
    queryFn: async () => {
      const comparison = await read({ directory, base, head, ...basesInput(given) });

      return comparison;
    },
    enabled: given.pullRequest !== undefined,
  };
}

// What's picked once the two are swapped, so the base's changes since the head left it show as the
// comparison's own: what was picked of each, as the comparison was read of it, picked as the other,
// so that swapping them back picks each as it was. None without a base to swap with.
export function swapped({ base, picked }: Comparison): Picked | undefined {
  return base === null ? undefined : { base: picked.head, head: picked.base };
}

// Whether the two are swapped, as far as what's picked of each tells: the worktree is the base, or the
// default base the head, as only swapping them has it.
export function isSwapped({ base, head }: Picked): boolean {
  return base === "worktree" || head === "default";
}

// What's picked once the branch checked out is compared again, as its pull request has it: with the base
// picked, as it was before the two were swapped, if they are.
export function ofWorktree(picked: Picked): Picked {
  return { base: isSwapped(picked) ? picked.head : picked.base, head: "worktree" };
}

// What the bar that names what's compared names: the head, by its branch or its commit's short hash,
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

// The comparison, once it's read, while there's something to compare.
function comparable(comparison: Comparison | undefined): Comparison | undefined {
  return comparison === undefined || headOf(comparison).commit === null ? undefined : comparison;
}

// What the two are once they're swapped, while there's a base to swap with.
function swapOf(comparison: Comparison | undefined): Picked | undefined {
  const compared = comparable(comparison);

  return compared && swapped(compared);
}

// Whether those keys open a picker, and swap the two, or swap them back, as compareTargets has them.
export function comparesBy(
  comparison: Comparison | undefined,
): Record<"picks" | "swaps" | "swapsBack", boolean> {
  const swaps = swapOf(comparison) !== undefined;
  const isBack = swaps && comparison !== undefined && isSwapped(comparison.picked);

  return {
    picks: comparable(comparison) !== undefined,
    swaps: swaps && !isBack,
    swapsBack: isBack,
  };
}

// What keys anywhere in the panel do to what's compared, once the comparison is read: a picker
// opens while there's something to compare, and the two swap while there's a base to swap with.
export function compareTargets(
  comparison: Comparison | undefined,
  onPicking: (picking: "base" | "head") => void,
  onPick: (picked: Picked) => void,
): CompareTargets {
  const { picks } = comparesBy(comparison);
  const swap = swapOf(comparison);

  return {
    pick: (picking) => {
      if (picks) {
        onPicking(picking);
      }

      return picks;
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
  const kept = comparison?.picked ?? picked;

  return kept.base === picked.base && kept.head === picked.head ? undefined : kept;
}
