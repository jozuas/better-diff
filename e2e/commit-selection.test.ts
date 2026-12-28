import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitOnBase,
  commitRow,
  committedBars,
  gitLines,
  rangeBar,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { button, clipboardOf, group, line, openFile } from "./panel";

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

// Commits a change to `a.txt` and a new `b.txt`, with a message of two paragraphs, and then a new
// `c.txt`.
function commitTwo(repository: string): void {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");
  commit(repository, "Change a, add b\n\nBecause a was wrong.", { author: "Ada Lovelace" });
  commitFile(repository, "c.txt", "c\n", "Add c");
}

test("clicking a commit's row selects it: COMMITTED FILES lists only its files, and the diff shows them all, under a bar of its whole message, its author, when it was written and its hash, with a button that copies the hash and then says so", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();

  const short = shortOf(repository, "HEAD~1");
  const hash = runGit(repository, ["rev-parse", "HEAD~1"]).trim();

  await expect(committedBars(page)).toHaveText([/^COMMITTEDa\.txt/u, /^COMMITTEDb\.txt/u]);
  await expect(line(page, "changed a")).toBeVisible();
  await expect(commitBar(page, short)).toContainText("Change a, add b");
  await expect(commitBar(page, short)).toContainText("Because a was wrong.");
  await expect(commitBar(page, short)).toContainText("Ada Lovelace");
  await expect(commitBar(page, short)).toContainText(hash);

  await button(page, "Copy commit hash").click();

  await expect.poll(clipboardOf(page)).toBe(hash);
  await expect(commitBar(page, short).getByText("Copied", { exact: true })).toBeVisible();
  await expect(commitBar(page, short).getByText("Copied", { exact: true })).toBeHidden();

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${short} (2)`)).toHaveText(["a.txt", "b.txt"]);
  expect(gitLines(repository, ["show", "--format=", "--name-only", "HEAD~1"])).toStrictEqual([
    "a.txt",
    "b.txt",
  ]);
});

test("clicking another commit selects it in place of what's selected, and the heading of COMMITS shows all the branch's commits, as COMMITTED FILES", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();
  await commitRow(page, "COMMITS (2)", "Add c").click();

  await expect(committedBars(page)).toHaveText([/^COMMITTEDc\.txt/u]);

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository)} (1)`)).toHaveText(["c.txt"]);

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(committedBars(page)).toHaveCount(3);
  await expect(page.getByRole("group", { name: /^Commit /u })).toHaveCount(0);

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (3)")).toHaveText(["a.txt", "b.txt", "c.txt"]);
});

test("a selected commit's bar shows above its file's bar once one of its files is opened on its own", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();
  await showTab(page, "Files");

  const short = shortOf(repository, "HEAD~1");

  await openFile(page, `FILES IN ${short} (2)`, "b.txt");

  await expect(committedBars(page)).toHaveText([/^COMMITTEDb\.txt/u]);
  await expect(commitBar(page, short)).toContainText("Because a was wrong.");
});

test("a merge commit's files show from its first parent, as GitHub shows one", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["checkout", "--quiet", "-b", "side"]);
  commitFile(repository, "side.txt", "side\n", "Add side");
  runGit(repository, ["checkout", "--quiet", "fix-login"]);
  commitFile(repository, "line.txt", "line\n", "Add line");
  runGit(repository, ["merge", "--quiet", "--no-ff", "--message", "Merge side", "side"]);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Merge side").click();
  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository)} (1)`)).toHaveText(["side.txt"]);
  expect(gitLines(repository, ["diff", "--name-only", "HEAD^1", "HEAD"])).toStrictEqual([
    "side.txt",
  ]);
});

test("a commit without a parent, selected in RECENT COMMITS, shows all its files as new", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  writeFile(repository, "a.txt", "a\n");
  writeFile(repository, "b.txt", "b\n");
  commit(repository, "Start");
  remoteBranch(repository, "origin/main");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "RECENT COMMITS", "Start").click();

  await expect(fileBar(page, "COMMITTED a.txt new +1 −0")).toBeVisible();
  await expect(fileBar(page, "COMMITTED b.txt new +1 −0")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository)} (2)`)).toHaveText(["a.txt", "b.txt"]);
  expect(runGit(repository, ["rev-list", "--parents", "HEAD"]).trim().split(" ")).toHaveLength(1);
});

test("the heading of NEW ON BASE shows all the base has done since the merge base, as FILES NEW ON BASE, and a commit of it selected shows its files", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnBase(repository, "fix-login", "base.txt");
  commitOnBase(repository, "fix-login", "other.txt");

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "NEW ON BASE (2)").click();

  await expect(fileBar(page, "COMMITTED other.txt new +1 −0")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, "FILES NEW ON BASE (2)")).toHaveText(["base.txt", "other.txt"]);
  expect(gitLines(repository, ["diff", "--name-only", "HEAD...origin/main"])).toStrictEqual([
    "base.txt",
    "other.txt",
  ]);

  await showTab(page, "Commits");
  await button(page, "NEW ON BASE").click();
  await commitRow(page, "NEW ON BASE (2)", "Add base.txt on main").click();
  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${shortOf(repository, "origin/main~1")} (1)`)).toHaveText([
    "base.txt",
  ]);
});

test("above its files, the view of all the branch's commits says which they are, and that of what's new on the base which those are, so neither is taken for the other, as does a file of one opened on its own, and a commit's view has its bar there instead", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnBase(repository, "fix-login", "base.txt");
  commitOnBase(repository, "fix-login", "other.txt");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(rangeBar(page)).toHaveText("fix-login since origin/main \u00B7 1 commit");
  expect(gitLines(repository, ["rev-list", "origin/main..HEAD"])).toHaveLength(1);

  await heading(page, "NEW ON BASE (2)").click();

  await expect(rangeBar(page)).toHaveText("New on origin/main since fix-login \u00B7 2 commits");
  await expect(committedBars(page)).toHaveCount(2);
  expect(gitLines(repository, ["rev-list", "HEAD..origin/main"])).toHaveLength(2);

  await showTab(page, "Files");
  await openFile(page, "FILES NEW ON BASE (2)", "base.txt");

  await expect(committedBars(page)).toHaveCount(1);
  await expect(rangeBar(page)).toHaveText("New on origin/main since fix-login \u00B7 2 commits");

  await showTab(page, "Commits");
  await button(page, "NEW ON BASE").click();
  await commitRow(page, "NEW ON BASE (2)", "Add base.txt on main").click();

  await expect(commitBar(page, shortOf(repository, "origin/main~1"))).toBeVisible();
  await expect(rangeBar(page)).toHaveCount(0);
});

test("a press anywhere in a group's heading beside its triangle opens the group, not only one on its text", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Add c").click();

  await expect(committedBars(page)).toHaveCount(1);

  const triangle = await button(page, "COMMITS").boundingBox();

  expect(triangle).not.toBeNull();

  await page.mouse.click(
    Number(triangle?.x) + Number(triangle?.width) + 60,
    Number(triangle?.y) + 2,
  );

  await expect(committedBars(page)).toHaveCount(3);
  await expect(rangeBar(page)).toHaveText("fix-login since origin/main \u00B7 2 commits");
  expect(gitLines(repository, ["diff", "--name-only", "origin/main...HEAD"])).toHaveLength(3);
});
