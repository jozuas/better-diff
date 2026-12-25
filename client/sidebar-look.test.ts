import * as fc from "fast-check";
import { expect, test } from "vitest";

import { roomForButton, sidebarLook } from "./sidebar-look";

test.each(["files", "commits", undefined] as const)(
  "the sidebar shows all of itself, with %s, at its width, and its button hides it",
  (tab) => {
    expect(sidebarLook(false, 320, tab)).toStrictEqual({
      column: { width: 320 },
      listed: true,
      tab,
      button: { name: "Hide sidebar", icon: "PanelLeftClose" },
    });
  },
);

test.each(["files", "commits", undefined] as const)(
  "the sidebar hidden, with %s in it, shows only its button, over the diff's corner, which shows it again, and no tab",
  (tab) => {
    expect(sidebarLook(true, 320, tab)).toStrictEqual({
      column: { position: "absolute", top: 0, left: 0, zIndex: 2 },
      listed: false,
      tab: undefined,
      button: { name: "Show sidebar", icon: "PanelLeftOpen" },
    });
  },
);

test("what's at the diff's top starts 8 past the sidebar's button, 6 in from the edge, while the sidebar is hidden, and 12 in from the edge while it shows", () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 100 }), (button) => {
      const buttonEnd = 6 + button;

      expect(12 + roomForButton(true, button) - buttonEnd).toBe(8);
      expect(12 + roomForButton(false, button)).toBe(12);
    }),
  );
});
