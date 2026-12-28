import { fact, hint, pickerRow, saying, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { pullIn } from "./threads";

test("once R has swapped what's compared, the view says so, and what brings it back, which the strip of keys names too, and the pull request's bar and its tab bring back its overview, as R does", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const swapped = saying(page, "Swapped: origin/main since fix-login. R swaps back.");
  const bar = pullIn(page).getByRole("button", { name: /^#12/u });

  await openOverview(page, app, pull);
  await expect(hint(page, "R", "Swap back")).toHaveCount(0);
  await page.keyboard.press("r");

  await expect(swapped).toBeVisible();
  await expect(hint(page, "R", "Swap back")).toBeVisible();
  await expect(hint(page, "R", "Swap")).toHaveCount(0);

  await page.keyboard.press("r");

  await expect(fact(pullBar(page), "Author")).toBeVisible();

  await page.keyboard.press("r");
  await expect(swapped).toBeVisible();
  await page.keyboard.press("p");

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(bar).toBeFocused();

  await page.keyboard.press("r");
  await expect(swapped).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(bar).toBeFocused();

  await page.keyboard.press("r");
  await expect(swapped).toBeVisible();
  await page.keyboard.press("ArrowRight");

  await expect(pullBar(page)).toBeFocused();
});

test("with another head picked, the pull request's bar shows its overview, of the branch checked out", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await openOverview(page, app, pull);
  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "origin/main").click();

  await expect(saying(page, "No commits since origin/main")).toBeVisible();

  await page.keyboard.press("p");

  await expect(saying(page, "No commits since origin/main")).toBeVisible();

  await page.keyboard.press("Enter");

  await expect(fact(pullBar(page), "Author")).toBeVisible();
});
