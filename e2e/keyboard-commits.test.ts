import { runGit } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitRow,
  committedBars,
  comparisonBar,
  emptyCommits,
  hint,
  picker,
  pickerField,
  pickerRow,
  shortOf,
  showTab,
  sidebarTab,
  strip,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, hunkBar } from "./keyboard";
import { box, button, group, row } from "./panel";

// The branch's history and the state of the worktree and the index, which no key here changes.
function state(repository: string): string {
  return [
    runGit(repository, ["log", "--format=%H", "--all"]),
    runGit(repository, ["status", "--porcelain", "--untracked-files=all"]),
  ].join("");
}

test("↓ moving focus to a commit's row selects the commit, → moves focus into its files' diff, Alt+↑ moves focus to its group's heading, leaving it selected, and Escape in a commit's row selects COMMITS's heading", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();
  await page.keyboard.press("ArrowDown");

  const newest = commitRow(page, "COMMITS (2)", "Change b.txt");

  await expect(newest).toBeFocused();
  await expect(commitBar(page, shortOf(repository))).toBeVisible();
  await expect(committedBars(page)).toHaveText([/^COMMITTEDb\.txt/u]);

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "b.txt")).toBeFocused();

  await newest.focus();
  await page.keyboard.press("Alt+ArrowUp");

  await expect(heading(page, "COMMITS (2)")).toBeFocused();
  await expect(commitBar(page, shortOf(repository))).toBeVisible();

  await newest.focus();
  await page.keyboard.press("Escape");

  await expect(committedBars(page)).toHaveCount(2);
  await expect(commitBar(page, shortOf(repository))).toHaveCount(0);

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (2)")).toHaveText(["a.txt", "b.txt"]);
});

test("B and H open the pickers from anywhere in the panel but a text field, showing Commits, which has the bar they open under, ↓ and Enter pick a row, Escape closes a picker, and R swaps the two", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await page.getByRole("textbox", { name: "Filter files" }).fill("b");

  await expect(picker(page, "base")).toHaveCount(0);

  await page.getByRole("textbox", { name: "Filter files" }).fill("");
  await row(page, "COMMITTED FILES (1)", "a.txt").getByRole("button", { name: "a.txt" }).click();
  await page.keyboard.press("b");

  await expect(pickerField(page, "base")).toBeFocused();
  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "true");

  const bar = await box(comparisonBar(page, "origin/main...fix-login"));
  const opened = await box(picker(page, "base"));

  expect(opened.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(opened.x).toBe(bar.x);

  await expect(pickerRow(page, "base", "main")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(comparisonBar(page, "main...fix-login")).toBeVisible();

  await page.keyboard.press("h");

  await expect(pickerField(page, "head")).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(picker(page, "head")).toHaveCount(0);
  await expect(button(page, "Head: fix-login")).toBeFocused();

  await page.keyboard.press("r");

  await expect(comparisonBar(page, "fix-login...main")).toBeVisible();
});

test("Show more commits takes focus as a commit's row does, and Enter presses it", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 101);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Show more commits").focus();
  await page.keyboard.press("Enter");

  await expect(group(page, "COMMITS (101)")).toHaveCount(101);
  await expect(button(page, "Show more commits")).toHaveCount(0);
});

test("once Show more commits lists more with focus in it, focus moves to the last commit listed before them, and ↓ moves on to the first of them, selecting it", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 205);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Show more commits").focus();
  await page.keyboard.press("Enter");

  await expect(group(page, "COMMITS (205)")).toHaveCount(201);
  await expect(commitRow(page, "COMMITS (205)", "Step 106")).toBeFocused();
  await expect(button(page, "Show more commits")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(commitRow(page, "COMMITS (205)", "Step 105")).toBeFocused();
  await expect(commitBar(page, shortOf(repository, "HEAD~100"))).toBeVisible();
  expect(runGit(repository, ["log", "--format=%s", "-1", "HEAD~100"])).toBe("Step 105\n");
});

test("the strip names what ← from the diff, and an arrow pressed nowhere, move focus to by the sidebar's tab that shows: the file list, or while Commits shows, the commit list", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  const before = state(repository);

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect(hint(page, "←", "File list")).toBeVisible();

  await page.keyboard.press("c");

  await expect(heading(page, "COMMITS (1)")).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect(hint(page, "←", "Commit list")).toBeVisible();
  await expect(hint(page, "←", "File list")).toHaveCount(0);

  await page.keyboard.press("ArrowLeft");

  await expect(heading(page, "COMMITS (1)")).toBeFocused();

  await sidebarTab(page, "Commits").click();

  await expect(hint(page, "↓", "Commit list")).toBeVisible();
  expect(state(repository)).toBe(before);
});

test("Enter and Backspace do nothing in a committed file's row or bar, nor on a commit's row, and the strip names only the keys that move, and those that pick what's compared", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "a.txt", "changed a again\n", "Change it again");

  const before = state(repository);

  await app.openPanel();
  await row(page, "COMMITTED FILES (1)", "a.txt").getByRole("button", { name: "a.txt" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Shift+Enter");

  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await expect(hint(page, "B", "Base")).toBeVisible();
  await expect(hint(page, "H", "Head")).toBeVisible();
  await expect(hint(page, "R", "Swap")).toBeVisible();
  await expect(strip(page).getByText(/Stage|Discard|Delete/u)).toHaveCount(0);

  await fileBar(page, "COMMITTED a.txt +1 −1").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Backspace");

  await expect(strip(page).getByText(/Stage|Discard|Delete/u)).toHaveCount(0);

  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").focus();
  await page.keyboard.press("Backspace");

  await expect(hint(page, "→", "Diff")).toBeVisible();
  await expect(hint(page, "⇧↓ ⇧↑|Shift\\+↓ Shift\\+↑", "Select")).toBeVisible();
  await expect(hint(page, "Esc", "All commits")).toBeVisible();
  expect(state(repository)).toBe(before);
});
