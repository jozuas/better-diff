import { rmSync } from "node:fs";

import { gitAt, writtenAt } from "../test/fetches";
import { addOrigin } from "../test/origin";
import { runGit } from "../test/repository";
import { branchOff, commitFile, commitOnto, hoursAgo, pickerRow, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";

test("once the pointer rests on the base's name, its tip says when the base was last known to be fetched, read again each time, and the head's says only its name", async ({
  app,
  page,
  repository,
}) => {
  const remote = addOrigin(repository);

  branchOff(repository);
  runGit(repository, ["push", "--quiet", "origin", "main"]);
  commitOnto(remote, "refs/heads/main", "main", "Work on main");
  gitAt(repository, hoursAgo(2), ["fetch", "--quiet", "origin"]);
  writtenAt(repository, hoursAgo(2));
  // So that Paseo can't fetch it since.
  rmSync(remote, { recursive: true });

  await app.openPanel();
  await showTab(page, "Commits");

  const base = button(page, "Base: origin/main");
  const tip = page.getByRole("tooltip");

  await expect(base).toBeVisible();
  await expect(page.getByText(/Last known fetch/u)).toHaveCount(0);

  await base.hover();

  await expect(tip).toHaveText("origin/main BLast known fetch of origin: 2h ago");
  await expect(tip).toBeInViewport({ ratio: 1 });

  await button(page, "Head: fix-login").hover();

  await expect(tip).toHaveText("fix-login H");

  gitAt(repository, hoursAgo(1), [
    "update-ref",
    "-m",
    "fetch origin --prune (paseo background fetch)",
    "refs/remotes/origin/main",
    "main",
  ]);
  await base.hover();

  await expect(tip).toHaveText("origin/main BLast known fetch of origin: 1h ago");
  expect(
    runGit(repository, ["log", "--walk-reflogs", "--format=%gs", "--max-count=1", "origin/main"]),
  ).toBe("fetch origin --prune (paseo background fetch)\n");
});

test("the tip of a base that's a local branch, or that nothing says was fetched, says only its name", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["remote", "add", "origin", "/nowhere"]);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Base: origin/main").hover();

  await expect(page.getByRole("tooltip")).toHaveText("origin/main B");

  await button(page, "Base: origin/main").click();
  await pickerRow(page, "base", "main").click();
  await button(page, "Head: fix-login").hover();
  await button(page, "Base: main").hover();

  await expect(page.getByRole("tooltip")).toHaveText("main B");
});
