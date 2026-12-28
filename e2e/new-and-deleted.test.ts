import { commitAll, deleteFile, runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { fileBar } from "./keyboard";
import { openFile } from "./panel";

test("a file's bar says after its path when the file was deleted or is new, but not of an untracked one, whose status says it", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "alpha\n");
  writeFile(repository, "gone.txt", "gone\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "beta\n");
  deleteFile(repository, "gone.txt");
  writeFile(repository, "added.txt", "added\n");
  runGit(repository, ["add", "added.txt"]);
  writeFile(repository, "untracked.txt", "untracked\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "gone.txt");

  await expect(fileBar(page, "MODIFIED gone.txt deleted +0 −1")).toBeVisible();
  await expect(fileBar(page, "MODIFIED gone.txt").getByText("deleted")).toBeVisible();

  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  await expect(fileBar(page, "MODIFIED a.txt +1 −1")).toBeVisible();

  await openFile(page, "UNTRACKED FILES (1)", "untracked.txt");

  await expect(fileBar(page, "UNTRACKED untracked.txt +1 −0")).toBeVisible();

  await openFile(page, "STAGED FILES (1)", "added.txt");

  await expect(fileBar(page, "STAGED added.txt new +1 −0")).toBeVisible();
  await expect(fileBar(page, "STAGED added.txt").getByText("new", { exact: true })).toBeVisible();
});

test("a binary file shows whether it was changed, is new or was deleted instead of its diff", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "changed.bin", Buffer.from([0, 1, 2]));
  writeFile(repository, "gone.bin", Buffer.from([0, 1, 2]));
  commitAll(repository);
  writeFile(repository, "changed.bin", Buffer.from([0, 1, 3]));
  deleteFile(repository, "gone.bin");
  writeFile(repository, "new.bin", Buffer.from([0, 7, 8, 9]));

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "changed.bin");

  await expect(page.getByText("Binary file, changed", { exact: true })).toBeVisible();

  await openFile(page, "MODIFIED FILES (2)", "gone.bin");

  await expect(page.getByText("Binary file, deleted", { exact: true })).toBeVisible();

  await openFile(page, "UNTRACKED FILES (1)", "new.bin");

  await expect(page.getByText("Binary file, new", { exact: true })).toBeVisible();
});
