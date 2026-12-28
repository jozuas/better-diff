import type { OpenFile } from "./groups";
import type { CommandIn } from "./keymap";
import type { Point } from "./menu";
import type { RowWays } from "./sidebar-hints";
import type { HeadingKeys, RowKeys } from "./sidebar-keys";
import type { SidebarStop } from "./sidebar-stops";

// What the sidebar's rows and headings hear things with, each with the row's file or the heading's
// group.
export interface StopHandlers {
  // Hears whether Shift was held.
  onPress: (file: OpenFile, shift: boolean) => void;
  // Hear each command a key gives with focus in a file's row, or a group's heading, and whether the
  // key is held down, and say whether they did anything with it.
  onRowKey: (command: CommandIn<"row">, row: RowKeys, repeat: boolean) => boolean;
  onHeadingKey: (command: CommandIn<"heading">, heading: HeadingKeys, repeat: boolean) => boolean;
  // Which ways keys move focus on from the row or heading, once it has focus.
  leadsFrom: (stop: SidebarStop) => RowWays;
  // Hears where the row's menu opens, as where it was right-clicked.
  onMenu: (file: OpenFile, point: Point) => void;
  // Hears that an action runs from the row or heading while focus is in it.
  onHold: (stop: SidebarStop) => void;
}
