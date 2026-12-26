import type { Page } from "@playwright/test";

import { runGit } from "../test/repository";
import { branchOff, commitFile, comparisonBar, showTab } from "./commits";
import { changesSettings, expect, test } from "./fixtures";
import { withGh } from "./gh";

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

  await app.openPanel();
  await showTab(page, "Commits");
  await expectBase(page, "origin/next");

  await withGh(daemon, async (gh) => {
    await gh.signOut(pull);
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

  await app.openPanel();
  await showTab(page, "Commits");
  await expectBase(page, "origin/next");

  await withGh(daemon, async (gh) => {
    await gh.uninstall(pull);
    commitFile(repository, "b.txt", "b\n");

    await expectBase(page, "origin/main");
  });
});
