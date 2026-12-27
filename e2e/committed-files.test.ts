import { commit } from "../test/commits";
import { deleteFile, runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  committedBars,
  comparisonBar,
  gitLines,
  saying,
  showTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, headingOf, status } from "./keyboard";
import { button, group, line, openFile, row, rowsOf } from "./panel";

// Commits `a.txt`, `b.txt` and `src/c.txt` on the branch, each changed or added.
function commitThree(repository: string): void {
  writeFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");
  commit(repository, "Change a, add b");
  commitFile(repository, "src/c.txt", "c\n");
}

test("COMMITTED FILES lists the files the branch's commits change, from the merge base to HEAD, as git diff base...HEAD lists them, a renamed one once, by its new path", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "old.txt", "one\ntwo\nthree\nfour\nfive\n");
  writeFile(repository, "gone.txt", "gone\n");
  branchOff(repository);
  runGit(repository, ["mv", "old.txt", "new.txt"]);
  deleteFile(repository, "gone.txt");
  commit(repository, "Rename and delete");
  commitThree(repository);
  commitOnBase(repository, "fix-login");

  await app.openPanel();

  const listed = gitLines(repository, ["diff", "--name-only", "origin/main...HEAD"]);

  expect(listed).toStrictEqual(["a.txt", "b.txt", "gone.txt", "new.txt", "src/c.txt"]);
  await expect(group(page, "COMMITTED FILES (5)")).toHaveText(rowsOf(...listed));
  await expect(headingOf(page, "MODIFIED FILES")).toHaveCount(0);

  await openFile(page, "COMMITTED FILES (5)", "new.txt");

  await expect(fileBar(page, "COMMITTED old.txt → new.txt")).toBeVisible();
});

test("a file committed and changed again since is in both lists Files has, the uncommitted changes' and COMMITTED FILES, each with its own diff", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "committed a\n");
  writeFile(repository, "a.txt", "changed again\n");

  await app.openPanel();

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["a.txt"]);
  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expect(line(page, "changed again")).toBeVisible();

  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();
  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  await openFile(page, "COMMITTED FILES (1)", "a.txt");

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(line(page, "committed a")).toBeVisible();
  await expect(line(page, "changed again")).toHaveCount(0);
  expect(status(repository)).toBe(" M a.txt\n");
});

test("where HEAD has no commits the base hasn't, COMMITTED FILES isn't listed but while its view is open, from RECENT COMMITS's heading, as \"COMMITTED FILES (0)\", and shows \"No commits since origin/main\", by the base's name", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);

  await showTab(page, "Commits");
  await page.getByRole("heading", { name: "RECENT COMMITS", exact: true }).click();

  await expect(saying(page, "No commits since origin/main")).toBeVisible();
  await expect(fileBar(page, "MODIFIED a.txt")).toHaveCount(0);

  await showTab(page, "Files");

  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();

  await showTab(page, "Commits");
  await uncommittedRow(page).click();
  await showTab(page, "Files");

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["a.txt"]);
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);
  expect(gitLines(repository, ["log", "--format=%H", "origin/main..HEAD"])).toStrictEqual([]);
});

test("COMMITTED FILES's heading opens all its files' diffs in one view, and a file's row opens the file's", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);

  await app.openPanel();
  await heading(page, "COMMITTED FILES (3)").click();

  await expect(committedBars(page)).toHaveCount(3);
  await expect(line(page, "changed a")).toBeVisible();
  await expect(line(page, "b")).toBeVisible();
  await expect(line(page, "c")).toBeVisible();

  await openFile(page, "COMMITTED FILES (3)", "b.txt");

  await expect(committedBars(page)).toHaveCount(1);
  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(line(page, "changed a")).toHaveCount(0);
});

test("the filter is in Files, and filters COMMITTED FILES, and its view, and only files: Commits lists all its commits", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);

  await app.openPanel();
  await heading(page, "COMMITTED FILES (3)").click();
  await expect(committedBars(page)).toHaveCount(3);
  await page.getByRole("textbox", { name: "Filter files" }).fill("C.TXT");

  await expect(group(page, "COMMITTED FILES (1 of 3)")).toHaveText(rowsOf("src/c.txt"));
  await expect(committedBars(page)).toHaveCount(1);
  await expect(fileBar(page, "COMMITTED src/c.txt")).toBeVisible();

  await showTab(page, "Commits");

  await expect(group(page, "COMMITS (2)")).toHaveText([
    /^Change src\/c\.txt/u,
    /^Change a, add b/u,
  ]);
});

test("Shift-clicking a file in COMMITTED FILES selects the files from the open one to it, and shows their diffs in one view", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);
  commitFile(repository, "d.txt", "d\n");

  await app.openPanel();
  await openFile(page, "COMMITTED FILES (4)", "b.txt");
  await row(page, "COMMITTED FILES (4)", "src/c.txt")
    .getByRole("button", { name: "src/c.txt", exact: true })
    .click({ modifiers: ["Shift"] });

  await expect(committedBars(page)).toHaveCount(3);
  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(fileBar(page, "COMMITTED d.txt")).toBeVisible();
  await expect(fileBar(page, "COMMITTED src/c.txt")).toBeVisible();
  await expect(fileBar(page, "COMMITTED a.txt")).toHaveCount(0);
});

test("opening Better Diff opens the first file Files lists, or where nothing's uncommitted, with COMMITS's heading selected, the first committed one", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(line(page, "changed a")).toBeVisible();
  await expect(committedBars(page)).toHaveCount(1);
  expect(status(repository)).toBe("");
});

test("staging the last unstaged file moves the view on to it in STAGED FILES, never on to COMMITTED FILES, and once it's committed, which moves HEAD and leaves nothing uncommitted, COMMITS's heading is selected, and it opens there", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);
  writeFile(repository, "b.txt", "changed b\n");

  await app.openPanel();
  await expect(fileBar(page, "MODIFIED b.txt")).toBeVisible();
  await button(page, "Stage b.txt").click();

  await expect(fileBar(page, "STAGED b.txt")).toBeVisible();
  await expect(committedBars(page)).toHaveCount(0);
  expect(status(repository)).toBe("M  b.txt\n");

  runGit(repository, ["commit", "--quiet", "--message", "Change b"]);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expect(group(page, "COMMITTED FILES (3)")).toHaveText(
    rowsOf("a.txt", "b.txt", "src/c.txt"),
  );
  await expect(committedBars(page)).toHaveCount(1);
  expect(status(repository)).toBe("");
});

test('discarding the last uncommitted file never moves the view on to a committed file: it opens none, and says "No uncommitted changes"', async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitThree(repository);
  writeFile(repository, "a.txt", "changed again\n");

  await app.openPanel();
  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await button(page, "Discard a.txt").click();
  await button(page, "Confirm discard?").click();

  await expect(saying(page, "No uncommitted changes")).toBeVisible();
  await expect(committedBars(page)).toHaveCount(0);
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);
  expect(status(repository)).toBe("");
});

test('"No changes" is for a panel with neither uncommitted nor committed changes', async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  await app.openPanel();

  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  await showTab(page, "Files");

  await expect(saying(page, "No changes")).toBeVisible();
  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);
  expect(status(repository)).toBe("");
});
