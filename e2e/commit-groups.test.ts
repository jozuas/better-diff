import type { Locator, Page } from "@playwright/test";

import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitNewFiles,
  commitOnBase,
  commitRow,
  emptyCommits,
  gitLines,
  hoursAgo,
  shortOf,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { box, button, dragDownBy, group } from "./panel";

test("COMMITS lists the commits HEAD has that the base hasn't, as git log base..HEAD lists them, the newest first, each with its subject, its author's name, its short hash and how long ago it was committed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commit(repository, "Shout the second line", { committed: hoursAgo(26), author: "Ada Lovelace" });
  commit(repository, "Rename the library", { committed: hoursAgo(3), author: "Grace Hopper" });
  commit(repository, "Add a new file", { committed: hoursAgo(0), author: "Tess" });

  await app.openPanel();

  await expect(group(page, "COMMITS (3)")).toHaveText([
    `Add a new fileTess${shortOf(repository, "HEAD")}1m ago`,
    `Rename the libraryGrace Hopper${shortOf(repository, "HEAD~1")}3h ago`,
    `Shout the second lineAda Lovelace${shortOf(repository, "HEAD~2")}1d ago`,
  ]);
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..HEAD"])).toStrictEqual([
    "Add a new file",
    "Rename the library",
    "Shout the second line",
  ]);
});

test("where HEAD has no commits the base hasn't, as in the main checkout with nothing unpushed, COMMITS is RECENT COMMITS: HEAD's newest 10, and then Show more commits, which lists more", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  commitFile(repository, "a.txt", "a\n", "Start");
  emptyCommits(repository, "Work", 11);
  remoteBranch(repository, "origin/main");

  await app.openPanel();

  const newest = Array.from(
    { length: 10 },
    (_, index) => new RegExp(`^Work ${11 - index}Test`, "u"),
  );

  await expect(headingOf(page, "COMMITTED FILES")).toHaveCount(0);
  await expect(group(page, "RECENT COMMITS")).toHaveText([...newest, "Show more commits"]);

  await button(page, "Show more commits").click();

  await expect(group(page, "RECENT COMMITS")).toHaveText([
    ...newest,
    /^Work 1Test/u,
    /^StartTest/u,
  ]);
  expect(runGit(repository, ["rev-list", "--count", "HEAD"])).toBe("12\n");
});

test("COMMITS lists the newest 100, and then Show more commits, which lists 100 more", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 105);

  await app.openPanel();

  const commits = group(page, "COMMITS (105)");

  await expect(commits).toHaveCount(101);
  await expect(commits.first()).toHaveText(/^Step 105Test/u);
  await expect(commits.nth(99)).toHaveText(/^Step 6Test/u);
  await expect(commits.last()).toHaveText("Show more commits");

  await button(page, "Show more commits").click();

  await expect(commits).toHaveCount(105);
  await expect(commits.last()).toHaveText(/^Step 1Test/u);
  await expect(button(page, "Show more commits")).toHaveCount(0);
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("105\n");
});

test("the commits are in a pane of their own along the bottom of the sidebar, up to half the room under the filter, so however many commits there are, the files are still in sight, and however many files, the commits are", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitNewFiles(repository, 60);
  emptyCommits(repository, "Step", 40);

  await app.openPanel();

  const files = group(page, "COMMITTED FILES (60)");
  const commits = group(page, "COMMITS (41)");

  await expect(files).toHaveCount(60);
  await expect(commits).toHaveCount(41);
  await expect(files.first()).toBeInViewport();
  await expect(commits.first()).toBeInViewport();
  await expect(files.last()).not.toBeInViewport();
  await expect(commits.last()).not.toBeInViewport();
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("41\n");
  expect(gitLines(repository, ["diff", "--name-only", "origin/main...HEAD"])).toHaveLength(60);
});

// The line above the commits, which resizes their pane, and says how tall it is.
function commitsLine(page: Page): Locator {
  return page.getByRole("separator", { name: "Commit list height" });
}

// How tall the commits' pane is, once it's laid out.
async function paneHeight(page: Page): Promise<number> {
  const line = commitsLine(page);

  await expect(line).not.toHaveAttribute("aria-valuenow", "0");

  return Number(await line.getAttribute("aria-valuenow"));
}

test("dragging the line above the commits resizes their pane, which the tab keeps", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 40);

  await app.openPanel();

  const line = commitsLine(page);
  const newest = commitRow(page, "COMMITS (40)", "Step 40");
  const before = await paneHeight(page);
  const { y } = await box(newest);

  await dragDownBy(page, line, -100);

  await expect(line).toHaveAttribute("aria-valuenow", String(before + 100));
  const after = await box(newest);

  expect(after.y).toBe(y - 100);
  expect(await page.evaluate("window.getSelection().toString()")).toBe("");

  await dragDownBy(page, line, 30);

  await expect(line).toHaveAttribute("aria-valuenow", String(before + 70));

  await page.reload();

  await expect(line).toHaveAttribute("aria-valuenow", String(before + 70));
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("40\n");
});

test("the commits' pane is no less than 80 pixels, and leaves the files no shorter than 80", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitNewFiles(repository, 30);
  emptyCommits(repository, "Step", 40);

  await app.openPanel();

  const line = commitsLine(page);
  const filter = page.getByRole("textbox", { name: "Filter files" }).locator("..");

  await expect(group(page, "COMMITTED FILES (30)")).toHaveCount(30);

  await dragDownBy(page, line, 1000);

  await expect(line).toHaveAttribute("aria-valuenow", "80");

  await dragDownBy(page, line, -2000);

  await expect
    .poll(async () => {
      const under = await box(filter);
      const { y, height } = await box(line);

      // The line's in the middle of what grabs it, a pixel tall.
      return Math.round(y + (height - 1) / 2 - (under.y + under.height));
    })
    .toBe(80);
  await expect(commitRow(page, "COMMITS (41)", "Step 40")).toBeInViewport();
  expect(gitLines(repository, ["diff", "--name-only", "origin/main...HEAD"])).toHaveLength(30);
});

test("a pane dragged taller than its commits is as tall as they are, until more of them fill the height it's dragged to", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 2);

  await app.openPanel();
  await expect(group(page, "COMMITS (2)")).toHaveCount(2);

  const line = commitsLine(page);
  const before = await paneHeight(page);

  await dragDownBy(page, line, -150);

  await expect(line).toHaveAttribute("aria-valuenow", String(before));

  emptyCommits(repository, "More", 40);

  await expect(group(page, "COMMITS (42)")).toHaveCount(42);
  await expect(line).toHaveAttribute("aria-valuenow", String(before + 150));
  expect(runGit(repository, ["rev-list", "--count", "origin/main..HEAD"])).toBe("42\n");
});

test("NEW ON BASE lists the commits the base has that HEAD hasn't, as git log HEAD..base lists them, and starts collapsed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  commitOnBase(repository, "fix-login", "base.txt");
  commitOnBase(repository, "fix-login", "other.txt");

  await app.openPanel();

  await expect(heading(page, "NEW ON BASE (2)")).toBeVisible();
  await expect(page.getByRole("button", { name: "NEW ON BASE", expanded: false })).toBeVisible();
  await expect(group(page, "NEW ON BASE (2)")).toHaveCount(0);

  await button(page, "NEW ON BASE").click();

  await expect(group(page, "NEW ON BASE (2)")).toHaveText([
    /^Add other\.txt on main/u,
    /^Add base\.txt on main/u,
  ]);
  expect(gitLines(repository, ["log", "--format=%s", "HEAD..origin/main"])).toStrictEqual([
    "Add other.txt on main",
    "Add base.txt on main",
  ]);
});
