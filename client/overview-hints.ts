import { along, elsewhere, hinted, listOf, reviewing } from "./key-hints";
import type { Hint } from "./key-hints";
import type { SidebarTab } from "./tab-state";
import type { Way } from "./ways";

// What the keys of a part of what's over a view's diffs act on: what E does to its text, if anything,
// whether it says what's changed since the viewer's review, and has a page on GitHub, what the sidebar
// lists, while it does, and which ways they move focus on to another part or a bar, or a file's.
interface OverviewKeys {
  more: string | undefined;
  hasSince: boolean;
  hasPage: boolean;
  list: SidebarTab | undefined;
  moves: readonly Way[];
  files: readonly Way[];
}

// The keys that work with focus in a part of a pull request's overview, or in a commit's bar.
export function overviewHints(
  { more, hasSince, hasPage, list, moves, files }: OverviewKeys,
  mac: boolean,
): Hint[] {
  return [
    ...(more === undefined ? [] : hinted("overview", ["more"], more, mac)),
    ...(hasSince ? hinted("overview", ["into"], "Since your review", mac) : []),
    ...along("overview", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...along("overview", ["fileDown", "fileUp"], files, "File", mac),
    ...(hasPage ? hinted("overview", ["onGitHub"], "GitHub", mac) : []),
    ...hinted("overview", ["out"], listOf(list), mac),
    ...elsewhere(mac),
  ];
}
