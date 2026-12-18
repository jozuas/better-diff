import { expect, test } from "vitest";

import { sidebarLook } from "./sidebar-look";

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
  "the sidebar hidden, with %s in it, shows only its button, as wide as it, over the diff, which shows it again, and no tab",
  (tab) => {
    expect(sidebarLook(true, 320, tab)).toStrictEqual({
      column: { zIndex: 2 },
      listed: false,
      tab: undefined,
      button: { name: "Show sidebar", icon: "PanelLeftOpen" },
    });
  },
);
