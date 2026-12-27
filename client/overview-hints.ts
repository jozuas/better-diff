import { elsewhere, hinted, listOf, reviewing } from "./key-hints";
import type { Hint } from "./key-hints";
import type { SidebarTab } from "./tab-state";

// What the keys of a part of a pull request's overview act on: what E does to its text, if anything,
// whether it says what's changed since the viewer's review, what the sidebar lists, while it does, and
// whether there's another part or a bar, or a file's, to move focus on to.
interface OverviewKeys {
  more: string | undefined;
  hasSince: boolean;
  list: SidebarTab | undefined;
  moves: boolean;
  files: boolean;
}

// The keys that work with focus in a part of a pull request's overview.
export function overviewHints(
  { more, hasSince, list, moves, files }: OverviewKeys,
  mac: boolean,
): Hint[] {
  return [
    ...(more === undefined ? [] : hinted("overview", ["more"], more, mac)),
    ...(hasSince ? hinted("overview", ["into"], "Since your review", mac) : []),
    ...(moves ? hinted("overview", ["down", "up"], "Move", mac) : []),
    ...reviewing(mac),
    ...(files ? hinted("overview", ["fileDown", "fileUp"], "File", mac) : []),
    ...hinted("overview", ["onGitHub"], "GitHub", mac),
    ...hinted("overview", ["out"], listOf(list), mac),
    ...elsewhere(mac),
  ];
}
