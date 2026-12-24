import type { ListedCommit } from "../shared/comparison";
import type { CommitGroup } from "./groups";
import { commitsSelected, endsOf } from "./selecting";
import type { RangeIn, Selected, SelectedIn } from "./tab-state";

type Rows = readonly ListedCommit[];

// The commits a group lists, as its rows show them.
export interface GroupRows {
  section: { group: CommitGroup };
  commits: Rows;
}

// The hashes of the commits that those with the hashes have in their histories, their own among them,
// as far as the rows tell which commits each follows.
function historyIn(rows: Rows, hashes: readonly string[]): ReadonlySet<string> {
  const listed = new Map(rows.map((row) => [row.hash, row]));
  const history = new Set(hashes);

  for (const hash of history) {
    const row = listed.get(hash);

    if (row !== undefined) {
      for (const parent of row.follows) {
        history.add(parent);
      }
    }
  }

  return history;
}

// The rows of a range's two ends.
interface Ends {
  // The one the other has in its history.
  older: ListedCommit;
  newer: ListedCommit;
}

// The rows of the commits with the two hashes, by which has the other in its history: none where
// neither has, or the rows haven't both.
function endsIn(rows: Rows, one: string, other: string): Ends | undefined {
  const first = rows.find(({ hash }) => hash === one);
  const second = rows.find(({ hash }) => hash === other);

  if (first === undefined || second === undefined) {
    return undefined;
  }

  if (historyIn(rows, [other]).has(one)) {
    return { older: first, newer: second };
  }

  return historyIn(rows, [one]).has(other) ? { older: second, newer: first } : undefined;
}

// What's selected from the commit, the anchor, to the one reached, both of the group, whose rows are
// given: the commit alone where they're the same, or else the range between them, where one of the
// two has the other in its history, and the newer nothing of what the group leaves out that the
// older's first parent hasn't, so that the range's diff has no changes but its commits'.
function selectedFrom(
  { group, anchor, reached }: RangeIn,
  rows: Rows,
): SelectedIn | RangeIn | undefined {
  if (anchor === reached) {
    return { group, hash: reached };
  }

  const ends = endsIn(rows, anchor, reached);

  return ends !== undefined && ends.newer.outside === ends.older.outsideBefore
    ? { group, anchor, reached }
    : undefined;
}

// The rows of the group, of all the groups', while it's among them.
function rowsIn(groups: readonly GroupRows[], group: CommitGroup): Rows | undefined {
  return groups.find(({ section }) => section.group === group)?.commits;
}

// What Shift-clicking a commit's row selects, of the rows of its group: the commits from the one
// that's selected in the group, or that a range there was selected from, to it, as selectedFrom has
// them, and where there's no such range, the commit alone.
export function rangeTo(
  selected: Selected | undefined,
  commit: SelectedIn,
  groups: readonly GroupRows[],
): SelectedIn | RangeIn {
  const from = commitsSelected(selected);

  if (from?.group !== commit.group) {
    return commit;
  }

  const { group, hash } = commit;
  const rows = rowsIn(groups, group);
  const range = { group, anchor: endsOf(from).anchor, reached: hash };

  return (rows && selectedFrom(range, rows)) ?? commit;
}

const none: ReadonlySet<string> = new Set();

// The hashes of the commits selected in the group: the one selected, or those of the range, whose
// diff has the changes of each.
export function selectedRows(
  selected: Selected | undefined,
  { section, commits: rows }: GroupRows,
): ReadonlySet<string> {
  const commits = commitsSelected(selected);

  if (commits?.group !== section.group) {
    return none;
  }

  const { anchor, reached } = endsOf(commits);
  const ends = anchor === reached ? undefined : endsIn(rows, anchor, reached);

  if (ends === undefined) {
    return new Set([anchor, reached]);
  }

  const before = historyIn(rows, ends.older.follows.slice(0, 1));
  const upTo = historyIn(rows, [ends.newer.hash]);

  return new Set(
    rows.map(({ hash }) => hash).filter((hash) => upTo.has(hash) && !before.has(hash)),
  );
}
