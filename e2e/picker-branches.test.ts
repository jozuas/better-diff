import { commit, danglingBranch } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import { branchOff, comparisonBar, picker, pickerField, pickerRow, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";

test("a branch that names a commit the repository hasn't is listed last in a picker, by its name alone, rather than the comparison failing for it, and picking it picks nothing", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");

  const lost = danglingBranch(repository, "refs/heads/a-lost");

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  await button(page, "Base: origin/main").click();

  const rows = picker(page, "base").getByRole("button");

  await expect(rows).toHaveText([/^Default: origin\/main/u, /^main/u, /^origin\/main/u, "a-lost"]);

  await pickerRow(page, "base", "a-lost").click();

  await expect(picker(page, "base")).toHaveCount(0);
  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  expect(runGit(repository, ["for-each-ref", "--format=%(objectname)", "refs/heads/a-lost"])).toBe(
    `${lost}\n`,
  );
  expect(() => runGit(repository, ["cat-file", "-e", lost])).toThrow("Command failed");
});

test("a local branch and a remote one that would be named alike are named with what tells them apart, as git names them, in a picker and in the bar", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");
  runGit(repository, ["update-ref", "refs/heads/origin/main", "HEAD"]);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: remotes/origin/main").click();

  await expect(picker(page, "base").getByRole("button")).toHaveText([
    /^Default: remotes\/origin\/main/u,
    /^main/u,
    /^heads\/origin\/main/u,
    /^remotes\/origin\/main/u,
  ]);

  await pickerRow(page, "base", "heads/origin/main").click();

  await expect(comparisonBar(page, "heads/origin/main...fix-login")).toBeVisible();
  expect(
    runGit(repository, [
      "for-each-ref",
      "--format=%(refname:short)",
      "refs/heads/origin/main",
      "refs/remotes/origin/main",
    ]),
  ).toBe("heads/origin/main\nremotes/origin/main\n");
});

test("a picker says that nothing matches what's typed, once no branch has it in its name and it names no commit, and Enter then picks nothing", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Fix the login");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").click();
  await pickerField(page, "base").fill("no-such-branch");

  await expect(picker(page, "base").getByText("No matching branch or commit")).toBeVisible();
  await expect(picker(page, "base").getByRole("button")).toHaveCount(0);

  await page.keyboard.press("Enter");

  await expect(pickerField(page, "base")).toBeFocused();
  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();

  await pickerField(page, "base").fill("ORIGIN");

  await expect(picker(page, "base").getByRole("button")).toHaveText([
    /^Default: origin\/main/u,
    /^origin\/main/u,
  ]);
  await expect(picker(page, "base").getByText("No matching branch or commit")).toHaveCount(0);
  expect(runGit(repository, ["branch", "--all", "--list", "*no-such-branch*"])).toBe("");
});
