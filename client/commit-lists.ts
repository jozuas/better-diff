import type { Commit } from "../shared/comparison";
import { headOf } from "./comparison";
import type { Comparison } from "./comparison";
import { agoLabel } from "./feedback";
import type { CommitGroup } from "./groups";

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

// How long ago the commit was committed, as of `now`, in milliseconds since 1970.
export function committedAgo({ committed }: Pick<Commit, "committed">, now: number): string {
  return agoLabel(now - committed * 1000);
}

// How a commit's row is named: by its short hash and its subject.
export function commitLabel({ short, subject }: Pick<Commit, "short" | "subject">): string {
  return `${short} ${subject}`;
}

// A group of commits, with how many of them it lists at most, and what tells it apart from a group
// of other commits, whose limit is its own.
export interface Limited {
  section: CommitSection;
  key: string;
  limit: number;
}

// The group with its limit: the one it was asked up to, or else how many it lists at first.
export function limited(section: CommitSection, limits: ReadonlyMap<string, number>): Limited {
  const key = JSON.stringify([section.group, section.range]);

  return { section, key, limit: limits.get(key) ?? section.first };
}

// The limits once the group is asked for more: a hundred more for it.
export function moreListed(
  limits: ReadonlyMap<string, number>,
  { key, limit }: Limited,
): Map<string, number> {
  return new Map(limits).set(key, limit + commitsListed);
}

// What a group's commits are read as: those listed, whether it has more, and when they were read,
// in milliseconds since 1970.
export interface ReadCommits {
  commits: readonly Commit[];
  more: boolean;
  readAt: number;
}

// What a group that has no commits to list reads.
export const noCommits = { commits: [], more: false };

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
  { section }: Limited,
  read: ReadCommits | undefined,
  collapsed: readonly string[],
  onMore: () => void,
): ListedSection {
  return Object.assign(shownCommits(read, collapsed.includes(section.group)), { section, onMore });
}
