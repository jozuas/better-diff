import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitRow,
  hint,
  pickerField,
  saying,
  shortOf,
  showTab,
  sidebarTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, headingOf, hunkBar, status } from "./keyboard";
import { button, group, openFile } from "./panel";

// Commits a change to `a.txt` on a branch off `main`, and leaves `b.txt` untracked.
function commitOneLeaveOne(repository: string): void {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");
}

test("while HEAD has a commit, the sidebar has two tabs, Commits and after it Files, a Better Diff tab starts with Files showing, and keeps which of the two shows once Paseo reloads", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();

  await expect(
    page.getByRole("tablist", { name: "Sidebar", exact: true }).getByRole("tab"),
  ).toHaveText(["Commits", "Files"]);
  await expect(sidebarTab(page, "Files")).toHaveAttribute("aria-selected", "true");
  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "false");
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["b.txt"]);

  await showTab(page, "Commits");

  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "true");
  await expect(group(page, "COMMITS (1)")).toHaveText([/^Change a\.txt/u]);
  await expect(page.getByRole("textbox", { name: "Filter files" })).toHaveCount(0);

  await page.reload();

  await expect(group(page, "COMMITS (1)")).toHaveText([/^Change a\.txt/u]);
  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "true");
  expect(status(repository)).toBe("?? b.txt\n");
});

test("while HEAD has no commit, the sidebar has neither tab, and is as in version 1, under its button's bar", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();

  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["a.txt"]);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide sidebar", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeVisible();
  expect(runGit(repository, ["rev-list", "--all"])).toBe("");
});

test('Commits starts with a row of the uncommitted changes, with how many files they change, each counted once, or "No uncommitted changes" while there are none', async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);
  writeFile(repository, "a.txt", "staged a\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "changed again\n");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(uncommittedRow(page)).toHaveText(/^Uncommitted changes2 files$/u);
  expect(status(repository)).toBe("MM a.txt\n?? b.txt\n");

  runGit(repository, ["checkout", "--quiet", "HEAD", "--", "a.txt"]);
  runGit(repository, ["clean", "--quiet", "--force"]);

  await expect(uncommittedRow(page, true)).toHaveText("No uncommitted changes");
  expect(status(repository)).toBe("");
});

test("while the uncommitted changes are selected, Files lists them in the worktree's groups, and nothing committed, and while COMMITS's heading or a commit is selected, the files it changes in COMMITTED FILES, and none of the uncommitted ones", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();

  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["b.txt"]);
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);

  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();
  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);
  await expect(headingOf(page, "UNTRACKED FILES")).toHaveCount(0);

  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (1)", "Change a.txt").click();
  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository)} (1)`)).toHaveText(["a.txt"]);
  await expect(headingOf(page, "UNTRACKED FILES")).toHaveCount(0);
  expect(status(repository)).toBe("?? b.txt\n");
});

test("while something else is selected, there are uncommitted changes, and Files shows, Commits has a dot after its name, which its tip tells of, and none while Commits shows, where their row is", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits");

  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(uncommittedRow(page)).toBeVisible();
  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits");

  await showTab(page, "Files");

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits, uncommitted changes");

  await sidebarTab(page, "Commits").hover();

  await expect(sidebarTab(page, "Commits").getByRole("tooltip")).toHaveText(
    "C · Uncommitted changes",
  );

  runGit(repository, ["clean", "--quiet", "--force"]);

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits");
  await expect(sidebarTab(page, "Commits").getByRole("tooltip")).toHaveText("C");
  expect(status(repository)).toBe("");
});

test("selecting in Commits leaves Commits showing, while the diff shows what's selected, so that commits are clicked through one after another there", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);
  commitFile(repository, "c.txt", "c\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").click();

  await expect(commitBar(page, shortOf(repository, "HEAD~1"))).toBeVisible();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await commitRow(page, "COMMITS (2)", "Change c.txt").click();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();
  await expect(fileBar(page, "COMMITTED c.txt")).toBeVisible();
  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "true");
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("2\n");
});

test("selecting the uncommitted changes again opens the file that was open in them, while they still list it, or else the first they list", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);
  writeFile(repository, "c.txt", "c\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (2)", "c.txt");
  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await uncommittedRow(page).click();

  await expect(fileBar(page, "UNTRACKED c.txt")).toBeVisible();

  await heading(page, "COMMITS (1)").click();
  runGit(repository, ["clean", "--quiet", "--force", "--", "c.txt"]);
  await expect(uncommittedRow(page)).toHaveText(/1 file$/u);
  await uncommittedRow(page).click();

  await expect(fileBar(page, "UNTRACKED b.txt")).toBeVisible();
  expect(status(repository)).toBe("?? b.txt\n");
});

test("once HEAD moves and leaves nothing uncommitted while the uncommitted changes are selected, as once an agent commits them all, COMMITS's heading is selected in their place, and the file that was open stays open, as they list it", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();

  await expect(fileBar(page, "UNTRACKED b.txt")).toBeVisible();

  runGit(repository, ["add", "b.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add b"]);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(group(page, "COMMITTED FILES (2)")).toHaveText(["a.txt", "b.txt"]);
  expect(status(repository)).toBe("");
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("2\n");
});

test("once the uncommitted changes are all gone otherwise, as once they're discarded, Files lists none, and the diff says \"No uncommitted changes\", until COMMITS's heading is selected", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await expect(fileBar(page, "UNTRACKED b.txt")).toBeVisible();
  await button(page, "Delete b.txt").click();
  await button(page, "Confirm delete?").click();

  await expect(saying(page, "No uncommitted changes")).toBeVisible();
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);
  expect(status(repository)).toBe("");

  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
});

test("F shows Files and C shows Commits, from anywhere in the panel but a text field, with focus in what's open or selected there, and `/` shows Files, with focus in the filter", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();

  await expect(button(page, "b.txt")).toBeFocused();

  await page.keyboard.press("c");

  await expect(uncommittedRow(page)).toBeFocused();

  await page.keyboard.press("f");

  await expect(button(page, "b.txt")).toBeFocused();

  await page.keyboard.press("c");
  await page.keyboard.press("/");

  const filter = page.getByRole("textbox", { name: "Filter files" });

  await expect(filter).toBeFocused();

  await page.keyboard.type("fc");

  await expect(filter).toHaveValue("fc");
  await expect(sidebarTab(page, "Files")).toHaveAttribute("aria-selected", "true");
  expect(status(repository)).toBe("?? b.txt\n");
});

test("with nothing open in Files, focus moves to the Files tab rather than to the filter, as the last uncommitted file goes, and with F or an arrow, so that the keys pressed next aren't typed", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await expect(button(page, "b.txt")).toBeFocused();

  runGit(repository, ["clean", "--quiet", "--force"]);

  await expect(saying(page, "No uncommitted changes")).toBeVisible();
  await expect(sidebarTab(page, "Files")).toBeFocused();

  await page.keyboard.press("c");

  await expect(uncommittedRow(page, true)).toBeFocused();

  await page.keyboard.press("f");

  await expect(sidebarTab(page, "Files")).toBeFocused();
  await expect(hint(page, "↓", "File list")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(sidebarTab(page, "Files")).toBeFocused();

  await page.keyboard.press("b");

  await expect(pickerField(page, "base")).toBeFocused();

  await page.keyboard.press("Escape");
  await showTab(page, "Files");

  await expect(page.getByRole("textbox", { name: "Filter files" })).toHaveValue("");
  expect(status(repository)).toBe("");
});

test("→ in COMMITS's heading, selected while only the first committed file is open, as once a tab starts with nothing uncommitted, opens all the branch's files, with focus in their diff", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "c.txt", "c\n");

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(fileBar(page, "COMMITTED c.txt")).toHaveCount(0);
  await expect(button(page, "a.txt")).toBeFocused();

  await page.keyboard.press("c");

  await expect(heading(page, "COMMITS (2)")).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(fileBar(page, "COMMITTED c.txt")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  expect(status(repository)).toBe("");
});

test("↓ and ↑ move focus only within Commits while it shows, selecting the uncommitted changes or the commit of each row they reach, → moves focus into the diff, to the first hunk it shows, and ← back to what's selected in Commits", async ({
  app,
  page,
  repository,
}) => {
  commitOneLeaveOne(repository);

  await app.openPanel();
  await expect(button(page, "b.txt")).toBeFocused();
  await page.keyboard.press("c");
  await page.keyboard.press("ArrowUp");

  await expect(uncommittedRow(page)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  const commit = commitRow(page, "COMMITS (1)", "Change a.txt");

  await expect(commit).toBeFocused();
  await expect(commitBar(page, shortOf(repository))).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(commit).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");

  await expect(hunkBar(page, "b.txt")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "b.txt")).toBeFocused();

  await page.keyboard.press("ArrowLeft");

  await expect(uncommittedRow(page)).toBeFocused();
  expect(status(repository)).toBe("?? b.txt\n");
});
