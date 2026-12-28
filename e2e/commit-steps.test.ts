import type { Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { branchOff, commitBar, commitFile, showTab, sidebarTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, hint, hunkBar } from "./keyboard";
import { button, line } from "./panel";
import { answerGitHub, pullOfFixLogin, showPull, threadBy, threadRow } from "./threads";

// Commits `first.txt`, `second.txt` and `third.txt` on a branch, one after the other. Gives the
// commits' short hashes, in that order.
function commitThree(repository: string): string[] {
  branchOff(repository);

  return ["first", "second", "third"].map((name) =>
    commitFile(repository, `${name}.txt`, `${name}\n`, `Add ${name}`).slice(0, 7),
  );
}

// Checks that the commit's diffs show, with focus in the first hunk of its file.
async function expectAt(page: Page, short: string | undefined, path: string): Promise<void> {
  await expect(commitBar(page, String(short))).toBeVisible();
  await expect(hunkBar(page, path)).toBeFocused();
}

test("[ goes to the older commit and ] to the newer one, from the diffs, with focus in the first hunk of its own, up to either end", async ({
  app,
  page,
  repository,
}) => {
  const [first, second, third] = commitThree(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (3)").click();
  await expect(hint(page, String.raw`\[ \]`, "Commit")).toBeVisible();
  await page.keyboard.press("[");
  await expectAt(page, third, "third.txt");
  await page.keyboard.press("[");
  await expectAt(page, second, "second.txt");
  await page.keyboard.press("[");
  await expectAt(page, first, "first.txt");
  await page.keyboard.press("[");
  await page.keyboard.press("]");
  await expectAt(page, second, "second.txt");
});

test("[ and ] show a commit from its message where that and its first hunk's bar both fit, and from the hunk where they don't, and ↑ on its first file's bar moves focus to the commit's", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const short = commitFile(repository, "a.txt", "a\n", "Add a").slice(0, 7);
  const body = Array.from({ length: 80 }, (_, index) => `Line ${index + 1}.`).join("\n\n");
  const long = commitFile(repository, "b.txt", "b\n", `Add b\n\n${body}`).slice(0, 7);

  await app.openPanel();
  await page.keyboard.press("]");
  await expectAt(page, short, "a.txt");
  await expect(commitBar(page, short).getByText("Add a")).toBeInViewport();
  await expect(hunkBar(page, "a.txt")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("]");
  await expect(hunkBar(page, "b.txt")).toBeFocused();
  await expect(line(page, "b")).toBeInViewport();
  await expect(commitBar(page, long).getByText("Add b")).not.toBeInViewport();
  await page.keyboard.press("ArrowUp");
  await expect(fileBar(page, "b.txt")).toBeFocused();
  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(commitBar(page, long)).toBeFocused();
  await expect(hint(page, "↓", "Move")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(fileBar(page, "b.txt")).toBeFocused();
});

test("] goes to the oldest commit from all of them, from Files too, and while the sidebar is hidden", async ({
  app,
  page,
  repository,
}) => {
  const [first, second] = commitThree(repository);

  await app.openPanel();
  await expect(button(page, "first.txt")).toBeFocused();
  await page.keyboard.press("s");
  await expect(sidebarTab(page, "Files")).toHaveCount(0);
  await page.keyboard.press("]");
  await expectAt(page, first, "first.txt");
  await page.keyboard.press("]");
  await expectAt(page, second, "second.txt");
  await expect(sidebarTab(page, "Files")).toHaveCount(0);
});

test("[ and ] go from commit to commit while the Pull request tab shows, with focus on one of its threads, and leave it showing", async ({
  app,
  page,
  repository,
}) => {
  const [first, second] = commitThree(repository);

  await answerGitHub(
    page,
    [{ thread: threadBy("grace"), place: { kind: "nowhere", why: "gone", path: "a.txt" } }],
    pullOfFixLogin,
  );
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "grace").focus();
  await page.keyboard.press("]");
  await expectAt(page, first, "first.txt");
  await page.keyboard.press("]");
  await expectAt(page, second, "second.txt");
  await expect(threadRow(page, "grace")).toBeVisible();
});

test("[ goes to the newest commit from the uncommitted changes, and is typed in a text field", async ({
  app,
  page,
  repository,
}) => {
  const third = commitThree(repository).at(-1);

  writeFile(repository, "a.txt", "changed\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await page.keyboard.press("/");
  await page.keyboard.type("[]");
  await expect(page.getByRole("textbox", { name: "Filter files" })).toHaveValue("[]");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(button(page, "a.txt")).toBeFocused();
  await page.keyboard.press("[");
  await expectAt(page, third, "third.txt");
});
