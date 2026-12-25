import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { branchOff, commitFile, hint, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, hunkBar, status } from "./keyboard";
import { box, button, group } from "./panel";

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

// A branch with a commit of its own, and an untracked file.
function commitOneLeaveOne(repository: string): void {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");
}

test("a button left of the sidebar's tabs hides the sidebar, leaving the diff the panel but for the button, which stays where it was and shows it again, and the tab keeps it hidden once Paseo reloads", async ({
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

  expect([hidden.x, hidden.y]).toStrictEqual([shown.x, shown.y]);
  expect(wide.x).toBeGreaterThanOrEqual(hidden.x + hidden.width);
  expect(wide.x).toBeLessThanOrEqual(hidden.x + hidden.width + 8);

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
