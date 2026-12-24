import type { Page } from "@playwright/test";

import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitOnto,
  commitRow,
  committedBars,
  comparisonBar,
  emptyCommits,
  gitLines,
  keepPaseoBase,
  pickerRow,
  shortOf,
  showTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf, hunkBar } from "./keyboard";
import { countOn } from "./numbered";
import { box, button, group, line, openFile, scrollToTop } from "./panel";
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

test("the worktree's changes and what's committed are read again apart, so the uncommitted changes refresh while the commit selected can't be read again", async ({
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

  await expect(commitBar(page, shortOf(repository, "HEAD~1"))).toBeVisible();
  await expect(uncommittedRow(page, true)).toBeVisible();

  await reads.refuse();
  commitFile(repository, "c.txt", "c\n");

  // Once the read and the three tries again that Paseo's queries make have failed.
  await expect.poll(reads.refused, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);

  writeFile(repository, "d.txt", "d\n");

  await expect(uncommittedRow(page)).toHaveText(/^Uncommitted changes1 file$/u);
});

test("a selected commit that can't be read at all, as once Paseo reloads while it can't reach the server, stays selected, while the sidebar lists the worktree's changes and says why, until it's read", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitFile(repository, "b.txt", "b\n");
  writeFile(repository, "c.txt", "c\n");

  const reads = await refuseCommitReads(page);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").click();

  const short = shortOf(repository, "HEAD~1");

  await expect(commitBar(page, short)).toBeVisible();

  await reads.refuse();
  await page.reload();

  await expect(page.getByText(/The host can't be reached\./u)).toBeVisible({ timeout: 20_000 });
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["c.txt"]);

  await reads.allow();
  await app.focus();

  await expect(commitBar(page, short)).toContainText("Change a.txt");

  await showTab(page, "Files");

  await expect(group(page, `FILES IN ${short} (1)`)).toHaveText(["a.txt"]);
});

test("the commits' groups follow a base that something else moves, as a fetch does, within a second or so", async ({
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

  await expect(heading(page, "NEW ON BASE (1)")).toBeVisible();
  expect(gitLines(repository, ["rev-list", "HEAD..origin/main"])).toHaveLength(1);
});

test("the default base follows the one Paseo keeps for the worktree within a second or so, as once another is picked in Paseo", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnto(repository, "refs/remotes/origin/develop", "origin/main", "Develop work");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  keepPaseoBase(repository, "refs/remotes/origin/develop");

  await expect(comparisonBar(page, "origin/develop...fix-login")).toBeVisible();

  keepPaseoBase(repository, "refs/remotes/origin/main");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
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

// Lines `<name> 1` to `<name> <count>`, each on a line of its own.
function numbered(name: string, count: number, changed: (line: number) => boolean = () => false) {
  return Array.from(
    { length: count },
    (_, index) => `${name} ${index + 1}${changed(index + 1) ? " changed" : ""}\n`,
  ).join("");
}

// Whether the line at the number is among those changed in two places far apart: lines 10 to 19,
// and 200 to 239.
function inTwoHunks(at: number): boolean {
  return (at >= 10 && at < 20) || (at >= 200 && at < 240);
}

// How far down the page the top of the line with the text is.
async function topOf(page: Page, text: string): Promise<number> {
  const { y } = await box(line(page, text));

  return y;
}

test("the line at the top of a committed file's view stays in place as an agent commits a change to the lines above it", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", numbered("a", 300));
  branchOff(repository);
  commitFile(repository, "a.txt", numbered("a", 300, inTwoHunks));

  await app.openPanel();
  await openFile(page, "COMMITTED FILES (1)", "a.txt");
  await scrollToTop(page, "a 210 changed");

  const y = await topOf(page, "a 210 changed");

  commitFile(
    repository,
    "a.txt",
    `${numbered("new", 20)}${numbered("a", 300, inTwoHunks)}`,
    "Add new lines",
  );

  await expect(line(page, "new 1")).toHaveCount(1);
  expect(await topOf(page, "a 210 changed")).toBe(y);
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..HEAD"])).toStrictEqual([
    "Add new lines",
    "Change a.txt",
  ]);
});

// Lines "a 1" to "a 200", with line 100 as "a first" and line 150 as "a second", which makes two
// hunks, with more unchanged lines before, between and after them than the view shows, after the
// lines given.
function twoChangesAfter(above: readonly string[]): string {
  const changed = numbered("a", 200)
    .split("\n")
    .slice(0, -1)
    .with(99, "a first")
    .with(149, "a second");

  return `${[...above, ...changed].join("\n")}\n`;
}

test("the unchanged lines shown in a committed file's view stay shown as an agent commits a change to the lines above them", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", numbered("a", 200));
  branchOff(repository);
  commitFile(repository, "a.txt", twoChangesAfter([]));

  await app.openPanel();
  await openFile(page, "COMMITTED FILES (1)", "a.txt");
  await countOn(page, 2, 43).click();

  await expect(line(page, "a 125")).toBeVisible();

  commitFile(repository, "a.txt", twoChangesAfter(["a added"]), "Add a line");

  await expect(line(page, "a added")).toBeVisible();
  await expect(line(page, "a 125")).toBeVisible();
  await expect(
    hunkBar(page, "a.txt", 3).getByRole("button", { name: "Hide 43 unchanged lines", exact: true }),
  ).toBeAttached();
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..HEAD"])).toStrictEqual([
    "Add a line",
    "Change a.txt",
  ]);
});

test("COMMITS keeps the commits Show more commits listed, with the one selected among them, as HEAD moves, and once Paseo reloads", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "work", 150);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Show more commits").click();
  await commitRow(page, "COMMITS (150)", "work 1").click();

  await expect(commitBar(page, shortOf(repository, "HEAD~149"))).toBeVisible();

  commitFile(repository, "b.txt", "b\n");

  const selected = commitBar(page, shortOf(repository, "HEAD~150"));
  const rows = group(page, "COMMITS (151)").getByRole("button");

  await expect(rows).toHaveCount(151);
  await expect(commitRow(page, "COMMITS (151)", "work 1")).toBeVisible();
  await expect(selected).toBeVisible();

  await page.reload();

  await expect(rows).toHaveCount(151);
  await expect(selected).toBeVisible();
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("151\n");
});

test("COMMITS lists more of its commits where commits landing on top of the one selected would leave it out", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "work", 100);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (100)", "work 1").click();

  await expect(commitBar(page, shortOf(repository, "HEAD~99"))).toBeVisible();

  commitFile(repository, "b.txt", "b\n");

  await expect(commitRow(page, "COMMITS (101)", "work 1")).toBeVisible();
  await expect(commitBar(page, shortOf(repository, "HEAD~100"))).toBeVisible();
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("101\n");
});
