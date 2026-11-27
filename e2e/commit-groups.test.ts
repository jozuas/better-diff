import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitNewFiles,
  commitOnBase,
  emptyCommits,
  gitLines,
  hoursAgo,
  shortOf,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { button, group } from "./panel";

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

test("the commits are in a pane of their own along the bottom of the sidebar, up to half its height, so however many commits there are, the files are still in sight, and however many files, the commits are", async ({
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
