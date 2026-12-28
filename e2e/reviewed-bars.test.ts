import type { Page } from "@playwright/test";

import { commitAll, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { fileBar, headingOf } from "./keyboard";
import { box, button } from "./panel";
import { reviewedBox } from "./reviewed";

const short = "src/a.txt";
const long = "src/middleware/of-a-longer-name.test.ts";

// How tall the files' bars are, once they've settled at the same height, that of the tallest.
async function heightOfBars(page: Page): Promise<number> {
  let height = 0;

  await expect
    .poll(async () => {
      const one = await box(fileBar(page, `MODIFIED ${short}`));
      const other = await box(fileBar(page, `MODIFIED ${long}`));

      ({ height } = other);

      return one.height - other.height;
    })
    .toBe(0);

  return height;
}

async function pressBoxes(page: Page): Promise<void> {
  await reviewedBox(page, `MODIFIED ${short}`).click();
  await reviewedBox(page, `MODIFIED ${long}`).click();
}

// Expects the files' bars to be as tall in a window that wide with the files marked as reviewed as
// without.
async function expectAsTall(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });

  const before = await heightOfBars(page);

  await pressBoxes(page);
  await expect(button(page, "Show diff")).toHaveCount(2);
  expect(await heightOfBars(page)).toBe(before);
  await pressBoxes(page);
  await expect(button(page, "Show diff")).toHaveCount(0);
}

test("a file's bar is no taller once it's marked as reviewed, however narrow the window, with Show diff in it, in words where there's room for them", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, short, "alpha\n");
  writeFile(repository, long, "alpha\n");
  commitAll(repository);
  writeFile(repository, short, "beta\n");
  writeFile(repository, long, "beta\n");

  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();

  await expectAsTall(page, 1400);
  await expectAsTall(page, 1000);
  await expectAsTall(page, 900);

  await page.setViewportSize({ width: 1400, height: 800 });
  await reviewedBox(page, `MODIFIED ${short}`).click();

  await expect(button(page, "Show diff")).toHaveText("Show diff");
});
