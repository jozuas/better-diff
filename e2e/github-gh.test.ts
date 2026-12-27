import type { Page } from "@playwright/test";

import { host } from "../test/github";
import { runGit } from "../test/repository";
import { branchOff, commitFile, comparisonBar, showTab } from "./commits";
import { discussPull, openDiscussed, threadSaying } from "./discussed";
import { changesSettings, expect, test } from "./fixtures";
import { withGh } from "./gh";
import { button } from "./panel";
import { comment, pending, review } from "./review";
import { buttonIn, pullIn, threadOf } from "./threads";

// For a daemon whose gh no other test has meanwhile.
changesSettings();

// Has `fix-login`, checked out off `main`, have a commit of its own, and `next` be where `main` is.
function fixLogin(repository: string): void {
  branchOff(repository);
  runGit(repository, ["branch", "next"]);
  commitFile(repository, "a.txt", "changed a\n");
}

// The branch is compared with this, once Paseo has looked for its pull request again, as it does as
// the branch changes, and else after two minutes.
async function expectBase(page: Page, base: string): Promise<void> {
  await expect(comparisonBar(page, `${base}...fix-login`)).toBeVisible({ timeout: 20_000 });
}

test("a branch is compared as one without a pull request once nobody's signed in to GitHub", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  fixLogin(repository);

  const pull = await pullRequest({ base: "next" });

  await app.openPanel(pull.found);
  await showTab(page, "Commits");
  await expectBase(page, "origin/next");

  await withGh(daemon, async (gh) => {
    gh.signOut();
    commitFile(repository, "b.txt", "b\n");

    await expectBase(page, "origin/main");
  });
});

test("a branch is compared as one without a pull request once the host has no gh", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  fixLogin(repository);

  const pull = await pullRequest({ base: "next" });

  await app.openPanel(pull.found);
  await showTab(page, "Commits");
  await expectBase(page, "origin/next");

  await withGh(daemon, async (gh) => {
    gh.uninstall();
    commitFile(repository, "b.txt", "b\n");

    await expectBase(page, "origin/main");
  });
});

test("the review says what to do about gh once nobody's signed in to it, and once the host has none, while Paseo still gives the pull request, whose threads still show", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  const { pull } = await discussPull(repository, pullRequest);
  const listed = pullIn(review(page));
  // As it's written, which the review lists on one line.
  const bobs = threadSaying(listed, "bob", "Why **this**?");

  await app.openPanel(pull.found);
  await showTab(page, "Commits");
  await button(page, "Review").click();

  // GitHub's read again once it's asked to resolve a thread, whatever it answers.
  async function resolve(): Promise<void> {
    await buttonIn(bobs, "Resolve thread").click();
  }

  await withGh(daemon, async (gh) => {
    gh.signOut();
    await resolve();

    await expect(
      listed.getByText(
        `These may be out of date. Sign in with \`gh auth login --hostname ${host}\` to review pull request #12`,
        { exact: true },
      ),
    ).toBeVisible();

    gh.uninstall();
    await resolve();

    await expect(
      listed.getByText(
        "These may be out of date. Install GitHub's CLI, `gh`, to review pull request #12",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(bobs).toBeVisible();
  });
});

test("once Paseo no longer gives the pull request, as nobody's signed in to gh, nothing of it shows, and the comments pending stay", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  const { pull } = await discussPull(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "changed 20", "And this?");

  await withGh(daemon, async (gh) => {
    gh.signOut();
    // As the branch changes, Paseo looks for its pull request again.
    commitFile(repository, "b.txt", "b\n");

    await expect(threadOf(page, "bob")).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText(/unresolved/u)).toHaveCount(0);
    await expect(pending(page, "And this?")).toBeVisible();

    await button(page, "Review (1)").click();

    await expect(pending(review(page), "And this?")).toBeVisible();
    await expect(pullIn(review(page))).toHaveCount(0);
  });
});
