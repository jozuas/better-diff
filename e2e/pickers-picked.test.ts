import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitOnto,
  commitRow,
  comparisonBar,
  hint,
  hoursAgo,
  picker,
  pickerField,
  pickerRow,
  saying,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading } from "./keyboard";
import { button } from "./panel";

// Branches off `main` onto `fix-login`, commits a change to `a.txt` there, and has the branch
// `feature`, off `origin/main`, at a commit of its own.
function withFeature(repository: string): void {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login", { committed: hoursAgo(1) });
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work", hoursAgo(5));
}

test("picking a head with no commits the base hasn't, or swapping to one, while a commit is selected, selects RECENT COMMITS's heading, and the diff says there are no commits since the base, rather than nothing", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (1)", "Fix the login").click();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();

  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "origin/main").click();

  await expect(comparisonBar(page, "origin/main...origin/main")).toBeVisible();
  await expect(heading(page, "RECENT COMMITS").first()).toBeVisible();
  await expect(saying(page, "No commits since origin/main")).toBeVisible();
  await expect(saying(page, "No changes")).toHaveCount(0);

  await showTab(page, "Files");

  await expect(heading(page, "COMMITTED FILES (0)")).toBeVisible();

  await showTab(page, "Commits");
  await button(page, "Head: origin/main").click();
  await pickerRow(page, "head", "Default: fix-login").click();
  await commitRow(page, "COMMITS (1)", "Fix the login").click();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();

  await button(page, "Swap base and head").click();

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();
  await expect(saying(page, "Swapped: origin/main since fix-login. R swaps back.")).toBeVisible();
  await expect(saying(page, "No changes")).toHaveCount(0);
  expect(runGit(repository, ["rev-list", "--count", "HEAD..origin/main"])).toBe("0\n");
});

test("a picker's field says which of the two it picks, a check mark marks the row of what's picked now, Default's until something else is picked, and the strip names the picker's keys while it's open", async ({
  app,
  page,
  repository,
}) => {
  withFeature(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();

  const marks = picker(page, "base").getByRole("img", { name: "Picked", exact: true });

  await expect(pickerField(page, "base")).toHaveAttribute(
    "placeholder",
    "Base: a branch or commit",
  );
  await expect(marks).toHaveCount(1);
  await expect(
    pickerRow(page, "base", "Default: origin/main").getByRole("img", {
      name: "Picked",
      exact: true,
    }),
  ).toBeVisible();
  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await expect(hint(page, "↩|Enter", "Pick")).toBeVisible();
  await expect(hint(page, "Esc", "Close")).toBeVisible();

  await pickerRow(page, "base", "feature").click();

  await expect(comparisonBar(page, "feature...fix-login")).toBeVisible();
  await expect(hint(page, "↩|Enter", "Pick")).toHaveCount(0);

  await button(page, "Base: feature").click();

  await expect(marks).toHaveCount(1);
  await expect(
    pickerRow(page, "base", "feature").getByRole("img", { name: "Picked", exact: true }),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await button(page, "Head: fix-login").click();

  await expect(pickerField(page, "head")).toHaveAttribute(
    "placeholder",
    "Head: a branch or commit",
  );
  await expect(
    pickerRow(page, "head", "Default: fix-login").getByRole("img", { name: "Picked", exact: true }),
  ).toBeVisible();
  await expect(picker(page, "head").getByRole("img", { name: "Picked", exact: true })).toHaveCount(
    1,
  );
  expect(runGit(repository, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("fix-login\n");
});
