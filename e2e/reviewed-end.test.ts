import type { Locator } from "@playwright/test";

import { writeFile } from "../test/repository";
import { branchOff, commitFile, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { box, openFile } from "./panel";
import { reviewedBox } from "./reviewed";

// How far right what's shown ends.
async function endOf(shown: Locator): Promise<number> {
  const { x, width } = await box(shown);

  return x + width;
}

test("what the checkbox of a file without actions says ends where the last button of one with them does", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "alpha\nbravo\n");
  branchOff(repository);
  commitFile(repository, "a.txt", "alpha\nBRAVO\n", "Shout bravo");
  writeFile(repository, "b.txt", "two\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");

  const stage = fileBar(page, "UNTRACKED b.txt").getByRole("button", {
    name: "Stage",
    exact: true,
  });

  const end = await endOf(stage);

  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();
  await showTab(page, "Files");
  await openFile(page, "COMMITTED FILES (1)", "a.txt");

  const said = reviewedBox(page, "COMMITTED a.txt").getByText("Reviewed", { exact: true });

  await expect(async () => {
    expect(Math.abs((await endOf(said)) - end)).toBeLessThan(1);
  }).toPass();
});
