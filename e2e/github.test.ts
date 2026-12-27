import type { Page } from "@playwright/test";

import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import { branchOff, comparisonBar, pickerRow, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";

// Commits a change on `fix-login`, off `main`, where `next` is too.
function fixLogin(repository: string): void {
  branchOff(repository);
  runGit(repository, ["branch", "next"]);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");
}

async function expectBase(page: Page, base: string): Promise<void> {
  await showTab(page, "Commits");
  await expect(comparisonBar(page, `${base}...fix-login`)).toBeVisible();

  await button(page, `Base: ${base}`).click();

  await expect(pickerRow(page, "base", `Default: ${base}`)).toContainText(
    "Base of pull request #12",
  );
}

test("the branch checked out is compared with the base of the pull request Paseo finds for it on GitHub", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  fixLogin(repository);

  const pull = await pullRequest({ base: "next" });

  await app.openPanel(pull.found);
  await expectBase(page, "origin/next");
  expect(await pull.reviews()).toStrictEqual([]);
});

test("a fork's branch is compared with the base of its pull request to the repository it's a fork of", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  fixLogin(repository);

  const pull = await pullRequest({ base: "next", isFork: true });

  await app.openPanel(pull.found);
  await expectBase(page, "upstream/next");
  expect(runGit(repository, ["remote"])).toBe("origin\nupstream\n");
});
