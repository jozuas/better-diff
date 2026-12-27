import { anywhere, hinted, listOf } from "./key-hints";
import type { Hint } from "./key-hints";
import type { SidebarTab } from "./tab-state";

// What the keys of a part of a pull request's overview act on: what E does to its text, if anything, and
// what the sidebar lists, while it does.
interface OverviewKeys {
  more: string | undefined;
  list: SidebarTab | undefined;
}

// The keys that work with focus in a part of a pull request's overview.
export function overviewHints({ more, list }: OverviewKeys, mac: boolean): Hint[] {
  return [
    ...(more === undefined ? [] : hinted("overview", ["more"], more, mac)),
    ...hinted("overview", ["onGitHub"], "GitHub", mac),
    ...hinted("overview", ["down", "up"], "Move", mac),
    ...hinted("overview", ["fileDown", "fileUp"], "File", mac),
    ...hinted("overview", ["out"], listOf(list), mac),
    ...anywhere(mac),
  ];
}
