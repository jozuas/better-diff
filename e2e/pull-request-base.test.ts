import { commit, remoteBranch } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitOnto,
  comparisonBar,
  keepPaseoBase,
  pickerRow,
  pressOn,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { answerPullRequest } from "./pull-request";

const none = { read: true, pullRequest: null };

// The pull request of `fix-login`, into the repository's `next`.
const intoNext = {
  read: true,
  pullRequest: {
    number: 12,
    branch: "fix-login",
    base: "next",
    repository: "ada/app",
    host: "github.com",
    isGitHub: true,
  },
};

// Branches off `main` onto `fix-login`, commits a change to `a.txt` there, and has `next` on both a
// fork, `origin`, and the repository it's of, `upstream`, each at a commit of its own, and Paseo
// keep `release` as the worktree's base.
function withFork(repository: string): void {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");
  runGit(repository, ["remote", "add", "origin", "https://github.com/grace/app.git"]);
  runGit(repository, ["remote", "add", "upstream", "git@github.com:ada/app.git"]);
  commitOnto(repository, "refs/remotes/origin/next", "origin/main", "Older work");
  commitOnto(repository, "refs/remotes/upstream/next", "origin/main", "Next work");
  remoteBranch(repository, "origin/release", "origin/main");
  keepPaseoBase(repository, "refs/remotes/origin/release");
}

test("the default base is the branch the pull request is into, on the remote it's on, once Paseo has read it, by itself, and the Default row says which pull request it's of", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);

  const answer = await answerPullRequest(page, { read: false, pullRequest: null });

  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "origin/release...fix-login")).toBeVisible();

  answer(intoNext);

  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();

  await button(page, "Base: upstream/next").click();

  await expect(pickerRow(page, "base", "Default: upstream/next")).toContainText(
    "Base of pull request #12",
  );
  expect(runGit(repository, ["merge-base", "upstream/next", "fix-login"])).toBe(
    runGit(repository, ["rev-parse", "origin/main"]),
  );
});

test("a default base that isn't known to be the pull request's says so in the Default row, and in the tip of its name: one with that base's name, and any other", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);
  runGit(repository, ["remote", "remove", "upstream"]);

  const mayNotBe = "May not be the base of pull request #12, next in ada/app";
  const notFetched = "Pull request #12's base, next in ada/app, isn't fetched";

  await answerPullRequest(page, intoNext);
  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "origin/next...fix-login")).toBeVisible();
  await button(page, "Base: origin/next").hover();

  await expect(page.getByRole("tooltip")).toContainText(mayNotBe);

  await button(page, "Base: origin/next").click();

  await expect(pickerRow(page, "base", "Default: origin/next")).toContainText(mayNotBe);

  await page.keyboard.press("Escape");
  runGit(repository, ["update-ref", "-d", "refs/remotes/origin/next"]);

  await expect(comparisonBar(page, "origin/release...fix-login")).toBeVisible();

  await button(page, "Base: origin/release").click();

  await expect(pickerRow(page, "base", "Default: origin/release")).toContainText(notFetched);
  expect(runGit(repository, ["branch", "--all", "--list", "*next"])).toBe("");
});

test("a branch of a remote whose URL names the pull request's repository on another host is the default base, before origin's, and Better Diff says it may not be the pull request's", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);
  runGit(repository, ["remote", "set-url", "upstream", "https://gitlab.com/ada/app.git"]);

  await answerPullRequest(page, intoNext);
  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();

  await button(page, "Base: upstream/next").click();

  await expect(pickerRow(page, "base", "Default: upstream/next")).toContainText(
    "May not be the base of pull request #12, next in ada/app",
  );
  expect(runGit(repository, ["config", "remote.origin.url"])).toContain("github.com");
});

test("a pull request opened, or gone, while Better Diff is open changes the default base within ten seconds or so", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);

  const answer = await answerPullRequest(page, none);

  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "origin/release...fix-login")).toBeVisible();

  answer(intoNext);

  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible({ timeout: 15_000 });

  answer(none);

  await expect(comparisonBar(page, "origin/release...fix-login")).toBeVisible({ timeout: 15_000 });
});

test("a base kept for the branch is the default one in place of its pull request's, until it's forgotten", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);

  await answerPullRequest(page, intoNext);
  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();

  await pressOn(page, "upstream/next", "origin/next", "Shift+Enter");

  await expect(comparisonBar(page, "origin/next...fix-login")).toBeVisible();

  await button(page, "Base: origin/next").click();
  await pickerRow(page, "base", "origin/next").click({ modifiers: ["Shift"] });

  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();
});

test("another branch checked out isn't compared with the base of the last one's pull request", async ({
  app,
  page,
  repository,
}) => {
  withFork(repository);
  runGit(repository, ["branch", "other"]);

  await answerPullRequest(page, intoNext);
  await app.openPanel();
  await showTab(page, "Commits");
  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();

  runGit(repository, ["switch", "--quiet", "other"]);

  await expect(comparisonBar(page, "origin/release...other")).toBeVisible();

  runGit(repository, ["switch", "--quiet", "fix-login"]);

  await expect(comparisonBar(page, "upstream/next...fix-login")).toBeVisible();
});
