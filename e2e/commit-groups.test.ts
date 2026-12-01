import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  emptyCommits,
  gitLines,
  hoursAgo,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf } from "./keyboard";
import { button, group } from "./panel";

test("COMMITS lists the commits HEAD has that the base hasn't, as git log base..HEAD lists them, the newest first, each with its subject, its author's name, its short hash and how long ago it was written, though a rebase committed them all just now", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  const rebased = hoursAgo(0);

  commit(repository, "Shout the second line", {
    authored: hoursAgo(26),
    committed: rebased,
    author: "Ada Lovelace",
  });
  commit(repository, "Rename the library", {
    authored: hoursAgo(3),
    committed: rebased,
    author: "Grace Hopper",
  });
  commit(repository, "Add a new file", { authored: rebased, committed: rebased, author: "Tess" });

  await app.openPanel();
  await showTab(page, "Commits");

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
  expect(gitLines(repository, ["log", "--format=%ct", "origin/main..HEAD"])).toStrictEqual(
    Array.from({ length: 3 }, () => String(rebased)),
  );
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

  await showTab(page, "Commits");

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
  await showTab(page, "Commits");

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
  await showTab(page, "Commits");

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
