import { commit } from "../test/commits";
import { deleteFile, makeExecutable, runGit, writeFile } from "../test/repository";
import { branchOff, commitFile, commitRow, committedBars, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, hunkBar, modeBar, status } from "./keyboard";
import { countOn, writeChanged } from "./numbered";
import { button, clipboardOf, group, line, openFile, row, selectLines } from "./panel";

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test("a committed file's bar says COMMITTED, and neither it, its hunk's bar nor its row in the sidebar has an action's button", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(line(page, "changed a")).toBeVisible();
  await row(page, "COMMITTED FILES (1)", "a.txt").hover();

  await expect(row(page, "COMMITTED FILES (1)", "a.txt").getByRole("button")).toHaveCount(1);
  await expect(fileBar(page, "COMMITTED a.txt").getByRole("button")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt").getByRole("button")).toHaveAccessibleName("Show entire file");
  await expect(
    page.getByRole("button", { name: /^(?:Stage|Unstage|Discard|Delete)/u }),
  ).toHaveCount(0);
  expect(status(repository)).toBe("");
});

test("a committed file's row's menu has the items that copy its paths and its name, and neither Copy file contents nor the ignore items", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "src/a b.txt", "a\n");

  await app.openPanel();
  await row(page, "COMMITTED FILES (1)", "src/a b.txt").click({ button: "right" });

  const menu = page.getByRole("menu", { name: "src/a b.txt" });

  await expect(menu.getByRole("menuitem")).toHaveText([
    "Copy full path",
    "Copy relative path",
    "Copy filename",
  ]);

  await menu.getByRole("menuitem", { name: "Copy relative path" }).click();

  await expect.poll(clipboardOf(page)).toBe("src/a b.txt");
});

test("a committed hunk's bar still shows and hides the unchanged lines before it, and the entire file", async ({
  app,
  page,
  repository,
}) => {
  writeChanged(repository, []);
  branchOff(repository);
  writeChanged(repository, [100, 110, 130]);
  commit(repository, "Change three lines");

  await app.openPanel();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await countOn(page, 2, 3).click();

  await expect(line(page, "a 104")).toBeVisible();

  await line(page, "a 110 changed").hover();
  await hunkBar(page, "a.txt", 2)
    .getByRole("button", { name: "Hide 3 unchanged lines", exact: true })
    .click();

  await expect(line(page, "a 104")).toBeHidden();

  await line(page, "a 100 changed").hover();
  await button(page, "Show entire file").first().click();

  await expect(line(page, "a 104")).toBeVisible();
  await expect(line(page, "a 1")).toBeVisible();

  await button(page, "Show only modified hunks").first().click();

  await expect(line(page, "a 1")).toHaveCount(0);
  await expect(line(page, "a 100 changed")).toBeVisible();
});

test("the bar over lines selected in a committed diff whose lines can't be commented on, as a commit's that a later one has rewritten, and the lines' menu, have only Copy", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "kept\nalpha\nbravo\n", "Add two");
  commitFile(repository, "a.txt", "rewritten\n", "Rewrite a");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Add two").click();
  await expect(line(page, "rewritten")).toHaveCount(0);
  await selectLines(page, "alpha", "bravo");

  const bar = page.getByRole("toolbar", { name: "Selection", exact: true });

  await expect(bar.getByRole("button")).toHaveCount(1);
  await expect(bar.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(bar.getByRole("separator")).toHaveCount(0);

  await line(page, "alpha").click({ button: "right" });

  const menu = page.getByRole("menu", { name: "a.txt" });

  await expect(menu.getByRole("menuitem")).toHaveText(["Copy"]);

  await menu.getByRole("menuitem", { name: "Copy", exact: true }).click();

  await expect.poll(clipboardOf(page)).toBe("alpha\nbravo");
});

test("a committed mode change shows in its bar, without buttons", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "run.sh", "echo a\n");
  branchOff(repository);
  writeFile(repository, "run.sh", "echo b\n");
  makeExecutable(repository, "run.sh");
  commit(repository, "Make run.sh executable");

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED run.sh")).toBeVisible();
  await expect(page.getByText("File mode 100644 → 100755", { exact: true })).toBeVisible();
  await expect(modeBar(page, "run.sh").getByRole("button")).toHaveCount(0);
  await expect(line(page, "echo b")).toBeVisible();
  expect(runGit(repository, ["diff", "--summary", "origin/main...HEAD"])).toBe(
    " mode change 100644 => 100755 run.sh\n",
  );
});

test("a deleted, a new, an empty and a binary committed file show as they do uncommitted", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "gone.txt", "gone\n");
  branchOff(repository);
  deleteFile(repository, "gone.txt");
  writeFile(repository, "empty.txt", "");
  writeFile(repository, "image.bin", Buffer.from([0x89, 0x50, 0x00, 0x47]));
  writeFile(repository, "new.txt", "added\n");
  commit(repository, "Four kinds");

  await app.openPanel();
  await page.getByRole("button", { name: "COMMITTED FILES (4)", exact: true }).click();

  await expect(group(page, "COMMITTED FILES (4)")).toHaveText([
    "empty.txt",
    "gone.txt",
    "image.bin",
    "new.txt",
  ]);
  await expect(committedBars(page)).toHaveCount(4);
  await expect(page.getByText("Empty file", { exact: true })).toBeVisible();
  await expect(page.getByText("Binary file, new", { exact: true })).toBeVisible();
  await expect(fileBar(page, "COMMITTED empty.txt new")).toBeVisible();
  await expect(fileBar(page, "COMMITTED gone.txt deleted +0 −1")).toBeVisible();
  await expect(fileBar(page, "COMMITTED image.bin new")).toBeVisible();
  await expect(fileBar(page, "COMMITTED new.txt new +1 −0")).toBeVisible();
  await expect(line(page, "gone")).toBeVisible();
  await expect(line(page, "added")).toBeVisible();
});

test("a committed file is collapsed where the worktree's attributes say it's generated, until Show diff shows its diff", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "out.js", "built\n");
  writeFile(repository, ".git/info/attributes", "out.js linguist-generated\n");

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED out.js")).toBeVisible();
  await expect(page.getByText("Generated file", { exact: true })).toBeVisible();
  await expect(line(page, "built")).toHaveCount(0);

  await button(page, "Show diff").click();

  await expect(line(page, "built")).toBeVisible();
});

// Commits `<number>.txt` for each number up to the count, each with the line "file <number>", the
// numbers padded so the files list in their order.
function commitFiles(repository: string, count: number): void {
  for (const number of Array.from({ length: count }, (_, index) => index + 1)) {
    writeFile(repository, `${String(number).padStart(3, "0")}.txt`, `file ${number}\n`);
  }

  commit(repository, `Add ${count} files`);
}

test("a view of more than 100 committed files shows the diffs of the first 100, in the sidebar's order, and under them a line that says how many it left out, while the sidebar lists every file, and opens any of them", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFiles(repository, 103);

  await app.openPanel();
  await expect(fileBar(page, "COMMITTED 001.txt")).toBeVisible();
  await page.getByRole("button", { name: "COMMITTED FILES (103)", exact: true }).click();

  await expect(committedBars(page)).toHaveCount(100);
  await expect(fileBar(page, "COMMITTED 100.txt")).toBeAttached();
  await expect(fileBar(page, "COMMITTED 101.txt")).toHaveCount(0);
  await expect(page.getByText("3 more files: open them from the file list")).toBeAttached();
  await expect(group(page, "COMMITTED FILES (103)")).toHaveCount(103);

  await openFile(page, "COMMITTED FILES (103)", "102.txt");

  await expect(fileBar(page, "COMMITTED 102.txt")).toBeVisible();
  await expect(line(page, "file 102")).toBeVisible();
  expect(
    runGit(repository, ["diff", "--name-only", "origin/main...HEAD"]).split("\n"),
  ).toHaveLength(104);
});

test("the filter brings committed files a view of more than 100 left out into it, and the find bar says how many files the view left out", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFiles(repository, 103);

  await app.openPanel();
  await expect(fileBar(page, "COMMITTED 001.txt")).toBeVisible();
  await page.getByRole("button", { name: "COMMITTED FILES (103)", exact: true }).click();
  await expect(committedBars(page)).toHaveCount(100);
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByRole("textbox", { name: "Find in diff", exact: true }).fill("file 1");

  await expect(page.getByText("3 files not searched", { exact: true })).toBeVisible();

  await page.getByRole("textbox", { name: "Filter files" }).fill("10");

  await expect(group(page, "COMMITTED FILES (5 of 103)")).toHaveText([
    "010.txt",
    "100.txt",
    "101.txt",
    "102.txt",
    "103.txt",
  ]);
  await expect(committedBars(page)).toHaveCount(5);
  await expect(fileBar(page, "COMMITTED 103.txt")).toBeVisible();
  await expect(page.getByText(/more files?: open/u)).toHaveCount(0);
  await expect(page.getByText(/files? not searched/u)).toHaveCount(0);
});
