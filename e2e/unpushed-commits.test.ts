import { join } from "node:path";

import type { Locator, Page } from "@playwright/test";

import { commit, startOn } from "../test/commits";
import { addOrigin } from "../test/origin";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitRow,
  comparisonBar,
  gitLines,
  pressOn,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { box, button, group } from "./panel";

// The marks of the commits unpushed to the remote branch in the page or a part of it.
function unpushed(within: Page | Locator, to = "origin/fix-login"): Locator {
  return within.getByRole("img", { name: `Unpushed to ${to}`, exact: true });
}

// The subjects of the commits HEAD has that the remote branch hasn't, the newest first.
function unpushedSubjects(repository: string): string[] {
  return gitLines(repository, ["log", "--format=%s", "origin/fix-login..HEAD"]);
}

// Starts the repository as branchOff does, with an `origin` that has `main` too, as Paseo fetches from
// it, which deletes `origin/main` where it hasn't.
function branchOffPushed(repository: string): void {
  addOrigin(repository);
  branchOff(repository);
  runGit(repository, ["push", "--quiet", "origin", "main"]);
}

test("a commit in COMMITS that the branch's remote branch hasn't has an arrow at the end of its subject's line, before how many files it changes, that names that branch, once the branch has been pushed, and until the commit is, within a second or so", async ({
  app,
  page,
  repository,
}) => {
  branchOffPushed(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await showTab(page, "Commits");

  const changeA = commitRow(page, "COMMITS (1)", "Change a.txt");

  await expect(changeA).toBeVisible();
  await expect(unpushed(page)).toHaveCount(0);

  runGit(repository, ["push", "--quiet", "--set-upstream", "origin", "fix-login"]);
  writeFile(repository, "b.txt", "b\n");
  writeFile(repository, "c.txt", "c\n");
  commit(repository, "Add two files");

  const added = commitRow(page, "COMMITS (2)", "Add two files");

  await expect(unpushed(added)).toHaveText("↑");
  await expect(unpushed(page)).toHaveCount(1);
  expect(unpushedSubjects(repository)).toStrictEqual(["Add two files"]);

  const arrow = await box(unpushed(added));
  const subject = await box(added.getByText("Add two files", { exact: true }));
  const files = await box(added.getByText("2", { exact: true }));

  expect(arrow.x).toBeGreaterThanOrEqual(subject.x + subject.width);
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(files.x);

  runGit(repository, ["push", "--quiet"]);

  await expect(unpushed(page)).toHaveCount(0);
  await expect(added).toBeVisible();
  expect(unpushedSubjects(repository)).toStrictEqual([]);
});

test("a commit in RECENT COMMITS is marked as one in COMMITS is, and those of a branch on the base it's pushed to, and of the base, aren't", async ({
  app,
  page,
  repository,
}) => {
  branchOffPushed(repository);
  commitFile(repository, "a.txt", "changed a\n");
  runGit(repository, ["push", "--quiet", "--set-upstream", "origin", "fix-login"]);
  commitFile(repository, "b.txt", "b\n");
  runGit(repository, ["push", "--quiet", "origin", "HEAD:main"]);

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(unpushed(commitRow(page, "RECENT COMMITS", "Change b.txt"))).toBeVisible();
  await expect(unpushed(page)).toHaveCount(1);
  expect(unpushedSubjects(repository)).toStrictEqual(["Change b.txt"]);

  commitOnBase(repository, "fix-login");
  runGit(repository, ["push", "--quiet", "--force", "origin", "main"]);
  await button(page, "NEW ON BASE").click();

  await expect(group(page, "NEW ON BASE (1)")).toBeVisible();
  await expect(unpushed(page)).toHaveCount(1);

  await pressOn(page, "origin/main", "origin/fix-login", "Enter");

  await expect(comparisonBar(page, "origin/fix-login...fix-login")).toBeVisible();
  await expect(commitRow(page, "COMMITS (1)", "Change b.txt")).toBeVisible();
  await expect(unpushed(page)).toHaveCount(0);
});

test("the commits of a fork's pull request, which Paseo has pushed as HEAD, are marked by the branch it's from", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  commitFile(repository, "a.txt", "a\n", "Start");
  runGit(repository, ["branch", "ada/fix-login"]);
  addOrigin(repository);
  runGit(repository, ["push", "--quiet", "origin", "main"]);
  runGit(repository, ["checkout", "--quiet", "ada/fix-login"]);

  const fork = join(repository, ".git", "fork.git");

  runGit(repository, ["init", "--quiet", "--bare", fork]);
  runGit(repository, ["remote", "add", "paseo-pr-12", fork]);

  for (const [name, value] of [
    ["remote.paseo-pr-12.push", "HEAD:refs/heads/fix-login"],
    ["branch.ada/fix-login.pushRemote", "paseo-pr-12"],
    ["branch.ada/fix-login.remote", "paseo-pr-12"],
    ["branch.ada/fix-login.merge", "refs/heads/fix-login"],
  ] as const) {
    runGit(repository, ["config", name, value]);
  }

  commitFile(repository, "a.txt", "changed a\n");
  runGit(repository, ["push", "--quiet"]);
  commitFile(repository, "b.txt", "b\n");

  await app.openPanel();
  await showTab(page, "Commits");

  const added = commitRow(page, "COMMITS (2)", "Change b.txt");

  await expect(unpushed(added, "paseo-pr-12/fix-login")).toBeVisible();
  await expect(unpushed(page, "paseo-pr-12/fix-login")).toHaveCount(1);

  runGit(repository, ["push", "--quiet"]);

  await expect(unpushed(page, "paseo-pr-12/fix-login")).toHaveCount(0);
  await expect(added).toBeVisible();
});
