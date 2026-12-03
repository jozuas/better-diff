import { runGit } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitOnto,
  commitRow,
  committedBars,
  comparisonBar,
  pickerRow,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { button, group } from "./panel";
import { refuseCommitReads } from "./refusing";

test("the commits' groups and COMMITTED FILES refresh as HEAD moves, as by a commit", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();

  await expect(group(page, "COMMITTED FILES (1)")).toHaveText(["a.txt"]);

  commitFile(repository, "b.txt", "b\n");

  await expect(group(page, "COMMITTED FILES (2)")).toHaveText(["a.txt", "b.txt"]);

  await showTab(page, "Commits");

  await expect(group(page, "COMMITS (2)")).toHaveText([/^Change b\.txt/u, /^Change a\.txt/u]);
});

test("a selected commit its group no longer lists, as once it's amended, is no longer selected: COMMITS's heading is, and all of the branch's commits show again", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change b.txt").click();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();

  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Add b"]);

  await expect(group(page, "COMMITS (2)")).toHaveText([/^Add b/u, /^Change a\.txt/u]);
  await expect(page.getByRole("group", { name: /^Commit /u })).toHaveCount(0);
  await expect(committedBars(page)).toHaveCount(2);

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (2)")).toHaveText(["a.txt", "b.txt"]);
});

test("a selected commit that can't be read again stays selected, as it was last read, and shows as it is once it's read again", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");

  const reads = await refuseCommitReads(page);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").click();

  const short = shortOf(repository, "HEAD~1");

  await expect(commitBar(page, short)).toBeVisible();

  await reads.refuse();
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work");
  await app.focus();

  // Once the read and the three tries again that Paseo's queries make have failed.
  await expect.poll(reads.refused, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);

  await reads.allow();
  commitOnto(repository, "refs/remotes/origin/main", "origin/main", "Fetched");
  await app.focus();

  await expect(heading(page, "NEW ON BASE (1)")).toBeVisible();
  await expect(commitBar(page, short)).toContainText("Change a.txt");

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${short} (1)`)).toHaveText(["a.txt"]);
});

test("a base that something else moves, as a fetch does, shows as it is once Paseo's window regains focus", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(heading(page, "COMMITS (1)")).toBeVisible();
  await expect(headingOf(page, "NEW ON BASE")).toHaveCount(0);

  commitOnto(repository, "refs/remotes/origin/main", "origin/main", "Fetched");
  await app.focus();

  await expect(heading(page, "NEW ON BASE (1)")).toBeVisible();
});

test("once Paseo reloads, a tab compares the base and the head it picked, and shows the commit it had selected", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();
  await pickerRow(page, "base", "feature").click();
  await commitRow(page, "COMMITS (2)", "Change a.txt").click();

  const short = shortOf(repository, "HEAD~1");

  await expect(commitBar(page, short)).toBeVisible();

  await page.reload();

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await expect(commitBar(page, short)).toContainText("Change a.txt");

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${short} (1)`)).toHaveText(["a.txt"]);
});
