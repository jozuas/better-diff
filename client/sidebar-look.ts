import type { SidebarTab } from "./tab-state";

// The button that hides the sidebar, or shows it again: its name, and its icon, Lucide's, which say
// what pressing it does.
export interface SidebarButton {
  name: string;
  icon: string;
}

// What shows of the sidebar, shown or hidden.
export interface SidebarLook {
  // Its own width while it shows, and none while it's hidden, so that it's as wide as its button,
  // and then over the diff beside it, so that its button's name shows whole, over the diff, once
  // the pointer rests on it. Not while it shows, as it would then cover the separator's edge.
  column: { width: number } | { zIndex: number };
  // Whether what it lists shows, beside the separator that resizes it, rather than a strip under its
  // button.
  listed: boolean;
  // The tab its bar shows, while it shows and has tabs.
  tab: SidebarTab | undefined;
  button: SidebarButton;
}

const hiding: SidebarButton = { name: "Hide sidebar", icon: "PanelLeftClose" };
const showing: SidebarButton = { name: "Show sidebar", icon: "PanelLeftOpen" };

// What shows of the sidebar, hidden or not, of the width it has while it shows, and the tab that
// shows in it, while it has tabs: while it shows, all of it, and while it's hidden, only the button
// that shows it again.
export function sidebarLook(
  hidden: boolean,
  width: number,
  tab: SidebarTab | undefined,
): SidebarLook {
  return hidden
    ? { column: { zIndex: 2 }, listed: false, tab: undefined, button: showing }
    : { column: { width }, listed: true, tab, button: hiding };
}
