import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitNewFiles,
  commitOnBase,
  commitRow,
  committedBars,
  gitLines,
  shortOf,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { box, button, clipboardOf, group, line, openFile } from "./panel";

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

test("clicking a commit's row selects it: COMMITTED FILES lists only its files, and the diff shows them all, under a bar of its whole message, its author, when it was committed and its hash, with a button that copies the hash and then says so", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();

  const short = shortOf(repository, "HEAD~1");
  const hash = runGit(repository, ["rev-parse", "HEAD~1"]).trim();

  await expect(group(page, `FILES IN ${short} (2)`)).toHaveText(["a.txt", "b.txt"]);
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
  expect(gitLines(repository, ["show", "--format=", "--name-only", "HEAD~1"])).toStrictEqual([
    "a.txt",
    "b.txt",
  ]);
});

test("clicking another commit selects it in place of the one selected, and the heading of COMMITS selects none again, showing all the branch's committed files", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();
  await commitRow(page, "COMMITS (2)", "Add c").click();

  await expect(group(page, `FILES IN ${shortOf(repository)} (1)`)).toHaveText(["c.txt"]);
  await expect(committedBars(page)).toHaveText([/^COMMITTEDc\.txt/u]);

  await heading(page, "COMMITS (2)").click();

  await expect(group(page, "COMMITTED FILES (3)")).toHaveText(["a.txt", "b.txt", "c.txt"]);
  await expect(committedBars(page)).toHaveCount(3);
  await expect(page.getByRole("group", { name: /^Commit /u })).toHaveCount(0);
});

test("selecting a commit, which changes the files listed above the commits, leaves every commit's row where it was, so the commits are clicked through one after another without the next moving from under the pointer, or out of sight", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  const forty = commitNewFiles(repository, 40);
  const one = commitNewFiles(repository, 1);
  const twelve = commitNewFiles(repository, 12);

  await app.openPanel();

  const rows = group(page, "COMMITS (3)");

  await expect(rows).toHaveCount(3);

  // Where each commit's row is, down the page.
  async function tops(): Promise<number[]> {
    const listed = await rows.all();
    const boxes = await Promise.all(listed.map(box));

    return boxes.map(({ y }) => y);
  }

  const before = await tops();

  // Clicks the row of the commit with as many files, and checks that it shows them, and that no
  // commit's row moved.
  async function select(count: number, hash: string): Promise<void> {
    const selected = commitRow(page, "COMMITS (3)", `Add ${count} files`);

    await selected.click();

    await expect(group(page, `FILES IN ${shortOf(repository, hash)} (${count})`)).toHaveCount(
      count,
    );
    await expect(selected).toBeInViewport();
    expect(await tops()).toStrictEqual(before);
  }

  await select(40, forty);
  await select(1, one);
  await select(12, twelve);

  expect(
    [forty, one, twelve].map(
      (hash) => gitLines(repository, ["show", "--format=", "--name-only", hash]).length,
    ),
  ).toStrictEqual([40, 1, 12]);
});

test("a selected commit's bar shows above its file's bar once one of its files is opened on its own", async ({
  app,
  page,
  repository,
}) => {
  commitTwo(repository);

  await app.openPanel();
  await commitRow(page, "COMMITS (2)", "Change a, add b").click();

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
  await commitRow(page, "COMMITS (3)", "Merge side").click();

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
  await commitRow(page, "RECENT COMMITS", "Start").click();

  await expect(group(page, `FILES IN ${shortOf(repository)} (2)`)).toHaveText(["a.txt", "b.txt"]);
  await expect(fileBar(page, "COMMITTED a.txt +1 −0")).toBeVisible();
  await expect(fileBar(page, "COMMITTED b.txt +1 −0")).toBeVisible();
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
  await heading(page, "NEW ON BASE (2)").click();

  await expect(group(page, "FILES NEW ON BASE (2)")).toHaveText(["base.txt", "other.txt"]);
  await expect(fileBar(page, "COMMITTED other.txt +1 −0")).toBeVisible();
  expect(gitLines(repository, ["diff", "--name-only", "HEAD...origin/main"])).toStrictEqual([
    "base.txt",
    "other.txt",
  ]);

  await button(page, "NEW ON BASE").click();
  await commitRow(page, "NEW ON BASE (2)", "Add base.txt on main").click();

  await expect(group(page, `FILES IN ${shortOf(repository, "origin/main~1")} (1)`)).toHaveText([
    "base.txt",
  ]);
});
