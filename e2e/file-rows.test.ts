import type { Locator, Page } from "@playwright/test";

import { runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { countSent, requestOf } from "./messages";
import { box, button, line, openFile, row } from "./panel";
import { changeAAndB } from "./review";
import { lapsedDot, reviewedBox } from "./reviewed";

const folders = "src/admin/components/charts/";
const chart = `${folders}costs.tsx`;
const styles = `${folders}costs.module.css`;

// The part of a file's name in its row, all of which is the text.
function part(shown: Locator, text: string): Locator {
  return shown.getByText(text, { exact: true });
}

interface Text {
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

async function isWhole(text: Locator): Promise<boolean> {
  const whole = await text.evaluate(
    ({ scrollWidth, clientWidth }: Text) => scrollWidth <= clientWidth,
  );

  return whole;
}

// Expects the row to show all of the file's name, starting and ending with these, before the button, with
// the folders cut short.
async function expectNamed(
  shown: Locator,
  [start, end]: [string, string],
  before: Locator,
): Promise<void> {
  await expect
    .poll(async () => {
      const name = await box(part(shown, end));
      const { x } = await box(before);

      return name.x + name.width <= x;
    })
    .toBe(true);
  expect(await isWhole(part(shown, start))).toBe(true);
  expect(await isWhole(part(shown, end))).toBe(true);
  expect(await isWhole(shown.getByText(folders))).toBe(false);
}

test("a file's row there's no room for the whole path in shows the file's name whole, beside its buttons too, with its folders cut short", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, chart, "chart\n");
  writeFile(repository, styles, "styles\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (2)", chart);

  const opened = row(page, "UNTRACKED FILES (2)", chart);
  const other = row(page, "UNTRACKED FILES (2)", styles);

  await expectNamed(opened, ["c", "osts.tsx"], button(page, `Delete ${chart}`));
  await other.hover();
  await expectNamed(other, ["costs.mo", "dule.css"], button(page, `Delete ${styles}`));

  await button(page, `Delete ${chart}`).click();
  await expectNamed(opened, ["c", "osts.tsx"], button(page, "Confirm delete?"));
  expect(runGit(repository, ["status", "--short", "-uall"])).toBe(`?? ${styles}\n?? ${chart}\n`);
});

test("a file's name there's no room for is cut short in its middle", async ({
  app,
  page,
  repository,
}) => {
  const path = "src/a-name-that-goes-on-for-much-longer-than-the-list-is-wide.test.ts";

  writeFile(repository, path, "a\n");

  await app.openPanel();

  const shown = row(page, "UNTRACKED FILES (1)", path);
  const end = await box(part(shown, ".test.ts"));
  const { x } = await box(button(page, `Delete ${path}`));

  expect(await isWhole(shown.getByText("a-name-that"))).toBe(false);
  expect(await isWhole(part(shown, ".test.ts"))).toBe(true);
  expect(end.x + end.width).toBeLessThanOrEqual(x);
});

test("a file's row hides its buttons once the pointer goes from its name to the diff in one move", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  const stage = button(page, "Stage b.txt");
  const name = await box(part(row(page, "MODIFIED FILES (2)", "b.txt"), "b.txt"));
  const diff = await box(line(page, "alpha"));

  await page.mouse.move(name.x + 2, name.y + 2);
  await expect(stage).toHaveCSS("opacity", "1");
  await page.mouse.move(name.x + 4, name.y + 4);
  await page.mouse.move(diff.x + 4, diff.y + 4);
  await expect(stage).toHaveCSS("opacity", "0");
});

// Rests the pointer on the file's row, and expects a tip to say that.
async function expectTip(page: Page, shown: Locator, says: string): Promise<void> {
  await shown.hover({ position: { x: 40, y: 10 } });
  await expect(page.getByRole("tooltip")).toHaveText(says);
}

test("once the pointer rests on a file's row whose path is cut short, the path shows whole over the row", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, chart, "chart\n");
  writeFile(repository, "short.txt", "short\n");

  await app.openPanel();

  const shown = row(page, "UNTRACKED FILES (2)", chart);

  await expectTip(page, shown, chart);

  const tip = await box(page.getByRole("tooltip"));
  const { y } = await box(shown);

  expect(tip.y + tip.height).toBeLessThanOrEqual(y);
});

test("once the pointer rests on the row of a file that has changed since it was marked as reviewed, that's said, after its path where that's cut short", async ({
  app,
  page,
  repository,
}) => {
  const said = "Changed since you reviewed it";
  const kept = countSent(page, requestOf("review.change"));

  changeAAndB(repository);
  writeFile(repository, chart, "chart\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await reviewedBox(page, "MODIFIED a.txt").click();
  await openFile(page, "UNTRACKED FILES (1)", chart);
  await reviewedBox(page, `UNTRACKED ${chart}`).click();
  await expect.poll(kept).toBe(2);

  writeFile(repository, "a.txt", "changed again\n");
  writeFile(repository, chart, "chart again\n");

  await expect(lapsedDot(page, "MODIFIED FILES (2)", "a.txt")).toBeVisible();
  await expectTip(page, row(page, "MODIFIED FILES (2)", "a.txt"), said);
  await expectTip(page, row(page, "UNTRACKED FILES (1)", chart), `${chart}${said}`);
});
