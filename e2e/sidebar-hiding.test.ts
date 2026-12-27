import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitRow,
  hint,
  saying,
  shortOf,
  sidebarTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { changeTwoHunks, fileBar, heading, hunkBar, status, strip, writeLong } from "./keyboard";
import { box, button, group, scrollToTop } from "./panel";

// The button that hides the sidebar, while it shows, or shows it again, while it's hidden.
function toggle(page: Page, hidden: boolean) {
  return page.getByRole("button", { name: hidden ? "Show sidebar" : "Hide sidebar", exact: true });
}

function tabs(page: Page) {
  return page.getByRole("tablist", { name: "Sidebar", exact: true });
}

// Where the left edge of what the locator finds is, as a poll reads it.
function leftOf(locator: Locator): () => Promise<number> {
  return async () => {
    const { x } = await box(locator);

    return x;
  };
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Texted {
  ownerDocument: {
    createRange: () => {
      selectNodeContents: (element: Texted) => void;
      getBoundingClientRect: () => { x: number };
    };
  };
}

// Where the element's text starts across the page, past its padding.
async function textStart(locator: Locator): Promise<number> {
  const start = await locator.evaluate((element: Texted) => {
    const range = element.ownerDocument.createRange();

    range.selectNodeContents(element);

    return range.getBoundingClientRect().x;
  });

  return start;
}

// Whether the text is beside the button that shows the sidebar, level with it, and starts after it.
function besideButton(page: Page, text: Locator): () => Promise<boolean> {
  return async () => {
    const shown = await box(toggle(page, true));
    const beside = await box(text);
    const start = await textStart(text);

    return (
      beside.y < shown.y + shown.height &&
      beside.y + beside.height > shown.y &&
      start >= shown.x + shown.width
    );
  };
}

// A branch with a commit of its own, and an untracked file.
function commitOneLeaveOne(repository: string): void {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");
}

test("a button left of the sidebar's tabs hides the sidebar, leaving the diff all of the panel's width, but for the button, which stays where it was, in the open file's bar, and shows it again, and the tab keeps it hidden once Paseo reloads", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["b.txt"]);

  const separator = page.getByRole("separator", { name: "File list width" });
  const bar = fileBar(page, "UNTRACKED b.txt");
  const shown = await box(toggle(page, false));
  const tabsBox = await box(tabs(page));
  const before = await box(bar);

  expect(shown.x + shown.width).toBeLessThanOrEqual(tabsBox.x);

  await toggle(page, false).click();

  await expect(toggle(page, true)).toBeFocused();
  await expect(tabs(page)).toHaveCount(0);
  await expect(separator).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Filter files" })).toHaveCount(0);
  await expect.poll(leftOf(bar)).toBeLessThan(before.x - 200);

  const hidden = await box(toggle(page, true));
  const wide = await box(bar);
  const panel = await box(strip(page));

  expect([hidden.x, hidden.y]).toStrictEqual([shown.x, shown.y]);
  expect([wide.x, wide.width]).toStrictEqual([panel.x, panel.width]);
  expect(await besideButton(page, bar.getByText("UNTRACKED", { exact: true }))()).toBe(true);

  await page.reload();

  // Paseo loads the plugin again first, which takes longer while other tests start daemons.
  await expect(bar).toBeVisible({ timeout: 20_000 });
  await expect(toggle(page, true)).toBeFocused();
  await expect(tabs(page)).toHaveCount(0);

  await toggle(page, true).click();

  await expect(tabs(page).getByRole("tab")).toHaveText(["Commits", "Files"]);
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["b.txt"]);
  await expect(separator).toHaveAttribute("aria-valuenow", "280");
  await expect.poll(leftOf(bar)).toBe(before.x);
  expect(status(repository)).toBe("?? b.txt\n");
});

test("while the sidebar is hidden, its button covers nothing of the bar of any file of a group, as each comes to the view's top", async ({
  app,
  page,
  repository,
}) => {
  writeLong(repository, "a.txt", "a");
  writeLong(repository, "b.txt", "b");

  await app.openPanel();
  await heading(page, "UNTRACKED FILES (2)").click();

  const first = fileBar(page, "UNTRACKED a.txt").getByText("UNTRACKED", { exact: true });
  const second = fileBar(page, "UNTRACKED b.txt").getByText("UNTRACKED", { exact: true });

  await expect(second).toBeAttached();
  await toggle(page, false).click();

  await expect.poll(besideButton(page, first)).toBe(true);
  expect(await besideButton(page, second)()).toBe(false);

  await scrollToTop(page, "b 30");

  await expect.poll(besideButton(page, second)).toBe(true);
  expect(status(repository)).toBe("?? a.txt\n?? b.txt\n");
});

test("while the sidebar is hidden, its button is right above the toggle between the entire file and only the hunks, on each hunk's bar", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await expect(hunkBar(page, "a.txt", 2)).toBeVisible();
  await toggle(page, false).click();

  const shown = await box(toggle(page, true));
  const first = hunkBar(page, "a.txt").getByRole("button", { name: "Show entire file" });
  const second = hunkBar(page, "a.txt", 2).getByRole("button", { name: "Show entire file" });

  await expect.poll(leftOf(first)).toBe(shown.x);
  await expect.poll(leftOf(second)).toBe(shown.x);

  const { width } = await box(first);

  expect(width).toBe(shown.width);
  expect(status(repository)).toBe(" M a.txt\n");
});

test("while the sidebar is hidden, its button covers nothing of the bar of the commit selected", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await sidebarTab(page, "Commits").click();
  await commitRow(page, "COMMITS (1)", "Change a.txt").click();

  const subject = commitBar(page, shortOf(repository)).getByText("Change a.txt", { exact: true });

  await expect(subject).toBeVisible();
  await toggle(page, false).click();

  await expect.poll(besideButton(page, subject)).toBe(true);
  expect(status(repository)).toBe("?? b.txt\n");
});

test("while the sidebar is hidden, its button covers nothing of what the view says with no changes", async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();
  await expect(saying(page, "No changes")).toBeVisible();

  await toggle(page, false).click();

  await expect.poll(besideButton(page, saying(page, "No changes"))).toBe(true);
  expect(status(repository)).toBe("");
});

test("while HEAD has no commit, the sidebar's button has a bar of its own, over the bar that names the branch", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["a.txt"]);

  const shown = await box(toggle(page, false));
  const filter = await box(page.getByRole("textbox", { name: "Filter files" }));

  expect(shown.y + shown.height).toBeLessThan(filter.y);

  await toggle(page, false).click();

  await expect(group(page, "UNTRACKED FILES (1)")).toHaveCount(0);
  await expect(fileBar(page, "UNTRACKED a.txt")).toBeVisible();
  expect(status(repository)).toBe("?? a.txt\n");
});

test("once the pointer rests on the sidebar's button, its name and its key show under it", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();
  await toggle(page, false).hover();

  await expect(toggle(page, false).getByRole("tooltip")).toHaveText("Hide sidebar  S");

  await toggle(page, false).click();
  await page.mouse.move(600, 400);
  await toggle(page, true).hover();

  await expect(toggle(page, true).getByRole("tooltip")).toHaveText("Show sidebar  S");
  expect(status(repository)).toBe("?? a.txt\n");
});

test("S hides the sidebar, or shows it again, from anywhere in the panel but a text field, leaving focus where it is, or with focus in the sidebar, on its button", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hint(page, "S", "Sidebar")).toBeVisible();

  await page.keyboard.press("s");

  await expect(toggle(page, true)).toBeFocused();
  await expect(button(page, "a.txt")).toHaveCount(0);

  await page.keyboard.press("s");

  await expect(button(page, "a.txt")).toBeVisible();
  await expect(toggle(page, false)).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeVisible();

  await button(page, "a.txt").click();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await page.keyboard.press("s");

  await expect(button(page, "a.txt")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("s");

  await expect(button(page, "a.txt")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  const filter = page.getByRole("textbox", { name: "Filter files" });

  await filter.click();
  await page.keyboard.press("s");

  await expect(filter).toHaveValue("s");
  await expect(toggle(page, false)).toBeVisible();
  expect(status(repository)).toBe("?? a.txt\n");
});

test("while the sidebar is hidden, an arrow pressed where keys act on nothing moves focus into the diff, and ←, F, C and `/` show the sidebar again, with focus where they move it", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await expect(button(page, "b.txt")).toBeFocused();
  await page.keyboard.press("s");
  await expect(toggle(page, true)).toBeFocused();

  await expect(hint(page, "↓", "Diff")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(hunkBar(page, "b.txt")).toBeFocused();

  await page.keyboard.press("ArrowLeft");

  await expect(button(page, "b.txt")).toBeFocused();

  await page.keyboard.press("s");
  await page.keyboard.press("c");

  await expect(uncommittedRow(page)).toBeFocused();

  await page.keyboard.press("s");
  await page.keyboard.press("f");

  await expect(button(page, "b.txt")).toBeFocused();

  await page.keyboard.press("s");
  await page.keyboard.press("/");

  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeFocused();
  expect(status(repository)).toBe("?? b.txt\n");
});

test("while the sidebar is hidden, keys in a file's view still open the next file it lists, or the one before", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");
  writeFile(repository, "b.txt", "b\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await page.keyboard.press("s");
  await page.keyboard.press("ArrowDown");
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("Alt+ArrowDown");

  await expect(fileBar(page, "UNTRACKED b.txt")).toBeFocused();

  await page.keyboard.press("Alt+ArrowUp");

  await expect(fileBar(page, "UNTRACKED a.txt")).toBeFocused();
  await expect(button(page, "a.txt")).toHaveCount(0);
  expect(status(repository)).toBe("?? a.txt\n?? b.txt\n");
});
