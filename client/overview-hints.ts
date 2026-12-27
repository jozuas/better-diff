import { elsewhere, hinted, listOf, reviewing } from "./key-hints";
import type { Hint } from "./key-hints";
import type { SidebarTab } from "./tab-state";

// What the keys of a part of a pull request's overview act on: what E does to its text, if anything,
// what the sidebar lists, while it does, and whether there's another part or a bar, or a file's, to move
// focus on to.
interface OverviewKeys {
  more: string | undefined;
  list: SidebarTab | undefined;
  moves: boolean;
  files: boolean;
}

// The keys that work with focus in a part of a pull request's overview.
export function overviewHints({ more, list, moves, files }: OverviewKeys, mac: boolean): Hint[] {
  return [
    ...(more === undefined ? [] : hinted("overview", ["more"], more, mac)),
    ...(moves ? hinted("overview", ["down", "up"], "Move", mac) : []),
    ...reviewing(mac),
    ...(files ? hinted("overview", ["fileDown", "fileUp"], "File", mac) : []),
    ...hinted("overview", ["onGitHub"], "GitHub", mac),
    ...hinted("overview", ["out"], listOf(list), mac),
    ...elsewhere(mac),
  ];
}
