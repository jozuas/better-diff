import { z } from "zod";

import type { CommitGroup, GroupName, SectionName } from "./groups";
import { defaultWidth } from "./resize";

const group = z.enum([
  "modified",
  "untracked",
  "staged",
  "committed",
]) satisfies z.ZodType<GroupName>;

const commitGroup = z.enum(["commits", "newOnBase"]) satisfies z.ZodType<CommitGroup>;

const section = z.union([group, commitGroup]) satisfies z.ZodType<SectionName>;

// A file opened from its group, files selected in it, or the group.
const open = z.union([
  z.object({ group, path: z.string() }),
  z.object({ group, paths: z.array(z.string()) }),
  z.object({ group }),
]);

// What narrows the committed files: a commit selected in a commits' group, by its hash, or all
// that's new on the base.
const narrowed = z.union([
  z.object({ group: commitGroup, hash: z.string() }),
  z.literal("newOnBase"),
]);

export type Narrowed = z.infer<typeof narrowed>;

// A commit selected in a commits' group.
export type SelectedIn = Exclude<Narrowed, "newOnBase">;

// What the panel keeps of each tab across reloads: the file list's width, the height the commits'
// pane is at most, if one's been wanted, what's open, if anything, the sections collapsed, and of
// those that start collapsed, the ones expanded, the filter, the base and the head picked, a branch
// by its full name or a commit by its hash, if any is, and what narrows the committed files, if
// anything does. A tab kept with only the width has the rest as a tab starts. What a tab kept besides, as the review it kept before the workspace kept reviews,
// isn't read.
export const tabState = z.object({
  fileListWidth: z.number(),
  commitsHeight: z.number().nullable().default(null),
  open: open.nullable().default(null),
  collapsed: z.array(section).default([]),
  expanded: z.array(section).default([]),
  filter: z.string().default(""),
  base: z.string().nullable().default(null),
  head: z.string().nullable().default(null),
  narrowed: narrowed.nullable().default(null),
});

export type TabState = z.infer<typeof tabState>;

// What a tab that keeps nothing yet shows.
export const startingTab: TabState = tabState.parse({ fileListWidth: defaultWidth });

// The sections that start collapsed: what's new on the base isn't about the branch, and can be
// long.
const startCollapsed: readonly SectionName[] = ["newOnBase"];

// The sections collapsed in a tab, from what it kept: those it kept collapsed, and of those that
// start collapsed, the ones it didn't keep expanded.
function collapsedIn({
  collapsed,
  expanded,
}: Pick<TabState, "collapsed" | "expanded">): SectionName[] {
  return [
    ...collapsed.filter((name) => !startCollapsed.includes(name)),
    ...startCollapsed.filter((name) => !expanded.includes(name)),
  ];
}

// What a tab keeps of the sections collapsed, which collapsedIn reads back.
function keptCollapse(collapsed: readonly SectionName[]): Pick<TabState, "collapsed" | "expanded"> {
  return {
    collapsed: collapsed.filter((name) => !startCollapsed.includes(name)),
    expanded: startCollapsed.filter((name) => !collapsed.includes(name)),
  };
}

// What a tab shows, as the panel has it: what's open and what narrows the committed files, if
// anything, the sections collapsed, the filter, the file list's width, the height the commits' pane
// is at most, if one's been wanted, and the base and the head picked.
export interface Shown {
  fileListWidth: number;
  commitsHeight: number | null;
  open: NonNullable<TabState["open"]> | undefined;
  collapsed: SectionName[];
  filter: string;
  base: string | null;
  head: string | null;
  narrowed: Narrowed | undefined;
}

// What a tab shows, from what it kept.
export function shownIn(kept: TabState): Shown {
  return {
    fileListWidth: kept.fileListWidth,
    commitsHeight: kept.commitsHeight,
    open: kept.open ?? undefined,
    collapsed: collapsedIn(kept),
    filter: kept.filter,
    base: kept.base,
    head: kept.head,
    narrowed: kept.narrowed ?? undefined,
  };
}

// What a tab keeps of what it shows, which shownIn reads back.
export function keptOf(shown: Shown): TabState {
  return {
    fileListWidth: shown.fileListWidth,
    commitsHeight: shown.commitsHeight,
    open: shown.open ?? null,
    ...keptCollapse(shown.collapsed),
    filter: shown.filter,
    base: shown.base,
    head: shown.head,
    narrowed: shown.narrowed ?? null,
  };
}
