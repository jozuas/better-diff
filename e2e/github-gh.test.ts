import type { Page } from "@playwright/test";

import { host } from "../test/github";
import { runGit } from "../test/repository";
import { branchOff, commitFile, comparisonBar, showTab } from "./commits";
import { askAbout, discussPull, openDiscussed } from "./discussed";
import { changesSettings, expect, test } from "./fixtures";
import { withGh } from "./gh";
import { heading } from "./keyboard";
import { confirmButton, postButton } from "./posting";
import { comment, openReview, pending } from "./review";
import { buttonIn, pullTab, reply, showPull, standingAt, threadOf } from "./threads";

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

test("a branch is still compared with its pull request's base once Paseo can't ask for that, as nobody's signed in to GitHub, or the host has no gh", async ({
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
    await expect(standingAt(page, `#12, Signed out of ${host}`)).toBeVisible({ timeout: 20_000 });
    await expectBase(page, "origin/next");

    gh.uninstall();
    commitFile(repository, "c.txt", "c\n");
    await expect(heading(page, "COMMITS (3)")).toBeVisible();
    await page.reload();
    await expect(standingAt(page, "#12, GitHub's CLI isn't installed")).toBeVisible();
    await expectBase(page, "origin/next");
  });
});

test("the Pull request tab says what to do about gh once nobody's signed in to it, and once the host has none, while Paseo still gives the pull request, whose threads still show", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  const { pull } = await discussPull(repository, pullRequest);

  await app.openPanel(pull.found);

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  const bobs = listed.getByRole("listitem").filter({ hasText: "Why this?" });

  // GitHub's read again once it's asked to resolve a thread, whatever it answers.
  async function resolve(): Promise<void> {
    await bobs.hover();
    await buttonIn(bobs, "Resolve thread").click();
  }

  await withGh(daemon, async (gh) => {
    gh.signOut();
    await resolve();

    await expect(notice).toHaveText(
      new RegExp(`^Signed out of ${host}.*gh auth login --hostname ${host}Copy.*As of `, "u"),
    );

    gh.uninstall();
    await buttonIn(notice, "Try again").click();

    await expect(notice).toHaveText(/^GitHub's CLI isn't installed.*As of /u);
    await expect(bobs).toBeVisible();
  });
});

test("once Paseo can't ask for the pull request, as nobody's signed in to gh, it stays with what's read of it, and why, and so, though the page reloads, does what's written for it, which goes to nobody else", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "And this?");
  await reply(page, "bob", "Because");

  await withGh(daemon, async (gh) => {
    gh.signOut();
    // As the branch changes, Paseo looks for its pull request again.
    commitFile(repository, "b.txt", "b\n");

    const listed = await showPull(page);
    const notice = listed.getByRole("status");

    await expect(notice).toContainText(`Signed out of ${host}`, { timeout: 20_000 });
    await expect(threadOf(page, "bob")).toBeVisible();

    await page.reload();

    await expect(pullTab(page)).toBeVisible();
    await expect(notice).toContainText(/As of \d/u);
    await expect(threadOf(page, "bob")).toContainText("Because");

    const opened = await openReview(page, 2);

    await expect(opened).toContainText("Because");
    await expect(pending(opened, "And this?")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(opened).toContainText(/Post 1 comment and 1 reply to .* #\d+, as /u);
    await expect(confirmButton(opened)).toBeEnabled();
    await page.keyboard.press("Enter");
    await expect(opened).toContainText("Nothing was posted. Sign in with");
    await expect(postButton(opened)).toBeVisible();
  });
});
