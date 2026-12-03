import type { Commit } from "../shared/comparison";
import { headOf } from "./comparison";
import type { Comparison } from "./comparison";
import { agoLabel } from "./feedback";
import type { CommitGroup } from "./groups";
import { commitsOf } from "./refresh";

// The commits a group lists: those one has that the other hasn't, or all the one has.
export interface CommitRange {
  to: string;
  not: string | null;
}

export interface CommitSection {
  group: CommitGroup;
  // What it's called, and its heading, with how many commits it has, where that's counted.
  title: string;
  heading: string;
  // None without a base to have commits.
  range: CommitRange | undefined;
  // How many commits it lists until it's asked for more.
  first: number;
  // Whether it has no commits to list.
  empty: boolean;
}

// How many commits a group lists at first, and how many more each time it's asked to.
const commitsListed = 100;

// How many of the head's newest commits show where it has none the base hasn't.
const recentCommits = 10;

// The sidebar's groups of commits, while the head has a commit: those it has that the base hasn't,
// or where it has none, or there's no base, its newest, and those the base has that it hasn't.
export function commitSections(comparison: Comparison): CommitSection[] {
  const { base, ahead, behind } = comparison;
  const { commit: head } = headOf(comparison);
  const baseCommit = base?.commit ?? null;

  if (head === null) {
    return [];
  }

  const own: CommitSection =
    baseCommit === null || ahead === 0
      ? {
          group: "commits",
          title: "RECENT COMMITS",
          heading: "RECENT COMMITS",
          range: { to: head, not: null },
          first: recentCommits,
          empty: false,
        }
      : {
          group: "commits",
          title: "COMMITS",
          heading: `COMMITS (${ahead})`,
          range: { to: head, not: baseCommit },
          first: commitsListed,
          empty: false,
        };

  return [
    own,
    {
      group: "newOnBase",
      title: "NEW ON BASE",
      heading: `NEW ON BASE (${behind})`,
      range: baseCommit === null ? undefined : { to: baseCommit, not: head },
      first: commitsListed,
      empty: behind === 0,
    },
  ];
}

// How long ago the time was, in seconds since 1970, as of `now`, in milliseconds since 1970.
export function agoOf(time: number, now: number): string {
  return agoLabel(now - time * 1000);
}

// How a commit's row is named: by its short hash and its subject.
export function commitLabel({ short, subject }: Pick<Commit, "short" | "subject">): string {
  return `${short} ${subject}`;
}

// A page of a group's commits: how many of its newest it leaves out, and how many it lists at most.
interface Page {
  skip: number;
  limit: number;
}

// How many pages a group of commits has been asked for, and what tells the group apart from a group
// of other commits, as of another base, which starts with one.
export interface PagesAsked {
  key: string;
  pages: number;
}

function keyOf({ group, range }: CommitSection): string {
  return JSON.stringify([group, range]);
}

// How many pages the group lists its commits by: those it was asked for, or else one.
function pagesAsked(section: CommitSection, asked: PagesAsked | undefined): number {
  return asked?.key === keyOf(section) ? asked.pages : 1;
}

// The pages the group lists its commits by: the first has as many as it lists at first, and each
// one it's asked for after it the hundred after those, so that those listed stay as they are while
// more are read, rather than being read again with them.
function pagesOf(section: CommitSection, asked?: PagesAsked): Page[] {
  return Array.from({ length: pagesAsked(section, asked) }, (_, page) =>
    page === 0
      ? { skip: 0, limit: section.first }
      : { skip: section.first + (page - 1) * commitsListed, limit: commitsListed },
  );
}

// How many pages the group has been asked for once it's asked for more: one more.
export function morePages(section: CommitSection, asked?: PagesAsked): PagesAsked {
  return { key: keyOf(section), pages: pagesAsked(section, asked) + 1 };
}

// What a group's commits are read as: those listed, whether it has more, and when they were read,
// in milliseconds since 1970.
export interface ReadCommits {
  commits: readonly Commit[];
  more: boolean;
  readAt: number;
}

// What a group that has no commits to list reads.
const noCommits = { commits: [], more: false };

// What lists a page of a range's commits in the directory's repository, as commits.list does.
type ListCommits = (
  input: CommitRange & Page & { directory: string },
) => Promise<{ commits: readonly Commit[]; more: boolean }>;

// A query of a page of a group's commits.
interface PageQuery {
  queryKey: (string | number | undefined)[];
  queryFn: () => Promise<ReadCommits>;
  enabled: boolean;
  staleTime: number;
}

// The queries of the pages the group lists its commits by, if there is such a group, each read while
// the group is expanded: of the directory's commits, as every query that's read again only once
// those may have changed is, and never for having been read long ago. A group without a base to
// have commits reads none, and asks for none.
export function pageQueries(
  directory: string,
  section: CommitSection | undefined,
  asked: PagesAsked | undefined,
  collapsed: readonly string[],
  list: ListCommits,
): PageQuery[] {
  if (section === undefined) {
    return [];
  }

  const { group, range } = section;

  return pagesOf(section, asked).map((page) => ({
    queryKey: [
      ...commitsOf(directory),
      "commits",
      group,
      JSON.stringify(range),
      page.skip,
      page.limit,
    ],
    queryFn: async () => {
      const listed = range === undefined ? noCommits : await list({ directory, ...range, ...page });

      return { commits: listed.commits, more: listed.more, readAt: Date.now() };
    },
    enabled: !collapsed.includes(group),
    staleTime: Infinity,
  }));
}

// What a group's pages are read as together, each as its query has read it, if it has: the commits
// of those read, up to the first that isn't, whether it has more after them, which the last says
// once they're all read, and when the last of them was read. Unread until the first is.
export function readTogether(
  pages: readonly { data: ReadCommits | undefined }[],
): ReadCommits | undefined {
  const read: ReadCommits[] = [];

  for (const { data } of pages) {
    if (data === undefined) {
      break;
    }

    read.push(data);
  }

  const last = read.at(-1);

  return last === undefined
    ? undefined
    : {
        commits: read.flatMap(({ commits }) => commits),
        more: read.length === pages.length && last.more,
        readAt: last.readAt,
      };
}

// What a group shows of its commits, as read, if they are: none while it's collapsed.
function shownCommits(read: ReadCommits | undefined, collapsed: boolean): ReadCommits {
  return read === undefined || collapsed ? { ...noCommits, readAt: 0 } : read;
}

// A group's commits, as listed: those it shows, whether it has more, when they were read, and what
// lists more of them.
export interface ListedSection extends ReadCommits {
  section: CommitSection;
  onMore: () => void;
}

// The group with what it shows of its commits, as read, if they are, and what lists more of them.
export function listedSection(
  section: CommitSection,
  read: ReadCommits | undefined,
  collapsed: readonly string[],
  onMore: () => void,
): ListedSection {
  return Object.assign(shownCommits(read, collapsed.includes(section.group)), { section, onMore });
}
