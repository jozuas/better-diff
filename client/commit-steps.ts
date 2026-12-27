import { pageQuery } from "./commit-lists";
import type { CommitSection, ReadCommits } from "./commit-lists";
import { headOf } from "./comparison";
import type { Comparison } from "./comparison";
import type { CommitGroup } from "./groups";
import { commitsSelected, endsOf } from "./selecting";
import type { RangeIn, Selected, SelectedIn } from "./tab-state";

// To the commit older than what's selected, 1, which is listed after it, or to the newer one, -1.
export type CommitStep = 1 | -1;

// A page of a group's commits, the newest first, and whether it has more after them.
interface Page extends Pick<ReadCommits, "more"> {
  commits: readonly { hash: string }[];
}

type ReadPage = (section: CommitSection, page: number) => Promise<Page>;

type Ends = Pick<RangeIn, "anchor" | "reached">;

// The hashes of the commits found, whose first is the one stepped to, or none, or "unread" while commits that aren't read yet may tell.
type Found = readonly string[] | "unread";

// The most pages of a group's commits read to find what's beside the ones selected, as one without
// a base has all of its history to list.
const mostPages = 20;

// The commit beside those with the two hashes: none past either end, or where the group doesn't
// list both.
function besideThem(
  rows: readonly string[],
  more: boolean,
  { anchor, reached }: Ends,
  step: CommitStep,
): Found {
  const at = [rows.indexOf(anchor), rows.indexOf(reached)];
  const next = step === 1 ? Math.max(...at) + 1 : Math.min(...at) - 1;

  if (at.includes(-1)) {
    return more ? "unread" : [];
  }

  return next === rows.length && more ? "unread" : rows.slice(next, next + 1);
}

// The commit where stepping through all of a group's starts: its newest, or going to newer ones,
// its oldest.
function fromEnd(rows: readonly string[], more: boolean, step: CommitStep): Found {
  if (step === 1) {
    return rows;
  }

  return more ? "unread" : rows.slice(-1);
}

// The group stepped through from what's selected: the one that has it, or the head's own commits
// from the changes that aren't committed, or were since the last review, which none is newer than.
function groupFrom(selected: Selected | undefined, step: CommitStep): CommitGroup | undefined {
  if (selected === "newOnBase") {
    return selected;
  }

  if (selected === "uncommitted" || selected === "sinceReview") {
    return step === 1 ? "commits" : undefined;
  }

  return commitsSelected(selected)?.group ?? "commits";
}

// Whether the group stepped through from what's selected has a commit to go to, that isn't the one
// selected, as far as what's compared tells, once it's read.
export function canStep(
  selected: Selected | undefined,
  comparison: Comparison | undefined,
): boolean {
  if (comparison === undefined || headOf(comparison).commit === null) {
    return false;
  }

  const { ahead, behind } = comparison;
  // Without any of the head's own, its newest are listed.
  const commits = ahead === 0 ? Number.POSITIVE_INFINITY : ahead;
  const listed = groupFrom(selected, 1) === "newOnBase" ? behind : commits;

  return listed > (commitsSelected(selected) === undefined ? 0 : 1);
}

// What `find` finds among the group's commits, reading more pages of them until it has.
async function findIn(
  section: CommitSection,
  read: ReadPage,
  find: (rows: readonly string[], more: boolean) => Found,
  page = 0,
  before: readonly string[] = [],
): Promise<string | undefined> {
  if (page === mostPages) {
    return undefined;
  }

  const { commits, more } = await read(section, page);
  const rows = [...before, ...commits.map(({ hash }) => hash)];
  const found = find(rows, more);

  return found === "unread" ? findIn(section, read, find, page + 1, rows) : found[0];
}

// The commit older, 1, or newer, -1, than what's selected, of the groups: than all of a range, or
// with all of a group's selected, its newest or its oldest, unless it lists all of a history, whose
// oldest is too far to read to. None past either end. Reads no more pages of the group's commits
// than it takes to tell.
async function commitBeside(
  selected: Selected | undefined,
  sections: readonly CommitSection[],
  step: CommitStep,
  read: ReadPage,
): Promise<SelectedIn | undefined> {
  const group = groupFrom(selected, step);
  const section = sections.find((each) => each.group === group);
  const commits = commitsSelected(selected);
  const isEndless = section?.range?.not === null;

  if (section === undefined || (commits === undefined && step === -1 && isEndless)) {
    return undefined;
  }

  const hash = await findIn(section, read, (rows, more) =>
    commits === undefined
      ? fromEnd(rows, more, step)
      : besideThem(rows, more, endsOf(commits), step),
  );

  return hash === undefined ? undefined : { group: section.group, hash };
}

// What keys step through the commits of what the tab compares with.
interface Stepping {
  directory: string;
  // What reads a page of a group's commits, unless it's read already.
  client: { fetchQuery: (query: ReturnType<typeof pageQuery>) => Promise<Page> };
  list: Parameters<typeof pageQuery>[3];
  selected: Selected | undefined;
  sections: readonly CommitSection[];
  // Selects the commit.
  onSelect: (commit: SelectedIn) => void;
  // Says why the commits can't be read.
  onFailed: (message: string) => void;
}

// What selects the commit older than what's selected, 1, or newer, -1, once it's found, and then
// calls `onSelected` with it, and says whether there are commits to look for it among.
export function commitStepper(stepping: Stepping) {
  const { directory, client, list, selected, sections, onSelect, onFailed } = stepping;

  return (step: CommitStep, onSelected: (commit: SelectedIn) => void): boolean => {
    async function go(): Promise<void> {
      try {
        const commit = await commitBeside(selected, sections, step, async (section, page) => {
          const read = await client.fetchQuery(pageQuery(directory, section, page, list));

          return read;
        });

        if (commit !== undefined) {
          onSelect(commit);
          onSelected(commit);
        }
      } catch (error) {
        onFailed(error instanceof Error ? error.message : String(error));
      }
    }

    void go();

    return sections.length > 0;
  };
}
