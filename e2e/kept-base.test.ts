import type { Page } from "@playwright/test";
import { z } from "zod";

import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnto,
  commitRow,
  comparisonBar,
  hint,
  keepPaseoBase,
  picker,
  pressOn,
  pickerRow,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { holdTold, keepRequest } from "./messages";
import { button } from "./panel";
import { refuseKeeping } from "./refusing";

// Branches off `main` onto `fix-login`, commits a change to `a.txt` there, and has the branches
// `feature` and `other`, off `origin/main`, each at a commit of its own.
function withBranches(repository: string): void {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work");
  commitOnto(repository, "refs/heads/other", "origin/main", "Other work");
}

function pin(page: Page, name: string) {
  return pickerRow(page, "base", name).getByRole("img", { name: "Kept for the branch" });
}

// From now on, notes the names of the comparison bars the page shows, each time they're others, if
// only until the next render. What's returned gives them, those shown now first. A string, since
// the tests typecheck without the DOM library.
async function watchBars(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(`(() => {
    const note = () => {
      for (const bar of document.querySelectorAll('[role="group"][aria-label*="..."]')) {
        const name = bar.getAttribute("aria-label");

        if (window.barsShown.at(-1) !== name) {
          window.barsShown.push(name);
        }
      }
    };

    window.barsShown = [];
    note();
    new MutationObserver(note).observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
    });
  })()`);

  return async () => z.array(z.string()).parse(await page.evaluate("window.barsShown"));
}

test("Shift+Enter in the base's picker keeps the branch as the base for the branch checked out, in every tab and client, but one that picked its own, once Paseo reloads too, and in no git config, until a press with Shift on it again forgets it", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  withBranches(repository);

  const config = runGit(repository, ["config", "--list"]);
  const other = otherDevice.page;

  await app.openPanel();
  await showTab(page, "Commits");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");
  await expect(comparisonBar(other, "origin/main...fix-login")).toBeVisible();

  await pressOn(page, "origin/main", "feature", "Shift+Enter");

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await expect(comparisonBar(other, "feature...fix-login")).toBeVisible();

  await pressOn(other, "feature", "other", "Enter");
  await expect(comparisonBar(other, "other...fix-login")).toBeVisible();
  await page.reload();
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  await button(page, "Base: feature").click();

  await expect(pickerRow(page, "base", "Default: feature")).toContainText("Kept for fix-login");
  await expect(pin(page, "feature")).toBeVisible();
  await expect(picker(page, "base").getByRole("img", { name: "Kept for the branch" })).toHaveCount(
    1,
  );

  await pickerRow(page, "base", "feature").click({ modifiers: ["Shift"] });

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  await expect(comparisonBar(other, "other...fix-login")).toBeVisible();
  expect(runGit(repository, ["config", "--list"])).toBe(config);
});

test("keeping another base with a press with Shift has a tab that picked its own compare with it", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "other").click({ modifiers: ["Shift"] });

  await expect(comparisonBar(page, "other...fix-login")).toBeVisible();

  await button(page, "Base: other").click();

  await expect(pickerRow(page, "base", "Default: other")).toContainText("Kept for fix-login");
  await expect(pin(page, "other")).toBeVisible();
});

test("a tab that picked its own base and keeps another compares with the one it picked until Paseo tells it of the one kept, and never with the default base before it", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  const told = await holdTold(page, keepRequest(z.string()));

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  const bars = await watchBars(page);

  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "other").click({ modifiers: ["Shift"] });
  await expect.poll(told.answered).toBe(true);
  commitFile(repository, "b.txt", "b\n");

  await expect(commitRow(page, "COMMITS (2)", "Change b.txt")).toBeVisible();
  expect(await bars()).toStrictEqual(["feature...fix-login"]);

  told.release();

  await expect(comparisonBar(page, "other...fix-login")).toBeVisible();
  expect(await bars()).toStrictEqual(["feature...fix-login", "other...fix-login"]);
});

test("a base picked in a tab before Paseo tells it of the one it kept stays picked", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  const told = await holdTold(page, keepRequest(z.string()));

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "other").click({ modifiers: ["Shift"] });
  await expect.poll(told.answered).toBe(true);
  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "main").click();
  await expect(comparisonBar(page, "main...fix-login")).toBeVisible();

  told.release();
  await button(page, "Base: main").click();

  await expect(pickerRow(page, "base", "Default: other")).toContainText("Kept for fix-login");
  await expect(comparisonBar(page, "main...fix-login")).toBeVisible();
});

test("a tab that forgets the base kept compares with it until Paseo tells it that it's forgotten", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  const told = await holdTold(page, keepRequest(z.null()));

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Shift+Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  const bars = await watchBars(page);

  await button(page, "Base: feature").click();
  await pickerRow(page, "base", "feature").click({ modifiers: ["Shift"] });
  await expect.poll(told.answered).toBe(true);
  commitFile(repository, "b.txt", "b\n");

  await expect(commitRow(page, "COMMITS (2)", "Change b.txt")).toBeVisible();
  expect(await bars()).toStrictEqual(["feature...fix-login"]);

  told.release();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  expect(await bars()).toStrictEqual(["feature...fix-login", "origin/main...fix-login"]);
});

test("a base is kept with its branch: another branch checked out has its own, and a branch renamed has none", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Shift+Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  runGit(repository, ["switch", "--quiet", "other"]);

  await expect(comparisonBar(page, "origin/main...other")).toBeVisible();

  runGit(repository, ["switch", "--quiet", "fix-login"]);

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();

  runGit(repository, ["branch", "--move", "renamed"]);

  await expect(comparisonBar(page, "origin/main...renamed")).toBeVisible();
});

test("the strip names what Shift+Enter does on the row the arrows moved to, where its branch can be kept, or forgotten, and Default says where the default base comes from", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);
  keepPaseoBase(repository, "refs/heads/other");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: other").click();

  const keeps = hint(page, "⇧↩|Shift\\+Enter", "Keep for branch");

  await expect(pickerRow(page, "base", "Default: other")).toContainText(
    "Paseo's base for the worktree",
  );
  await expect(pickerRow(page, "base", "feature")).toBeVisible();
  await expect(hint(page, "↩|Enter", "Pick")).toBeVisible();
  await expect(keeps).toHaveCount(0);
  await page.keyboard.press("Shift+Enter");
  await expect(picker(page, "base")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(keeps).toBeVisible();

  await page.keyboard.press("Escape");
  await pressOn(page, "other", "feature", "Shift+Enter");
  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await button(page, "Base: feature").click();

  await expect(pin(page, "feature")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(hint(page, "⇧↩|Shift\\+Enter", "Forget")).toBeVisible();

  await page.keyboard.press("Shift+Enter");

  await expect(comparisonBar(page, "other...fix-login")).toBeVisible();

  await button(page, "Head: fix-login").click();

  await expect(pickerRow(page, "head", "feature")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(hint(page, "↩|Enter", "Pick")).toBeVisible();
  await expect(keeps).toHaveCount(0);
});

test("a base that can't be kept says why, and leaves the tab comparing as before", async ({
  app,
  page,
  repository,
}) => {
  withBranches(repository);

  await refuseKeeping(page);
  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "feature", "Shift+Enter");

  await expect(page.getByText("The host can't be reached.")).toBeVisible();
  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
});
