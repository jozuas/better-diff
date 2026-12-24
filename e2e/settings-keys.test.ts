import type { Locator } from "@playwright/test";

import { expect, test } from "./fixtures";

// The smallest part of the page or section that has both texts.
function around(within: Locator, text: string, other: string): Locator {
  const page = within.page();

  return within
    .locator("div")
    .filter({ has: page.getByText(text, { exact: true }) })
    .filter({ has: page.getByText(other, { exact: true }) })
    .last();
}

test("Better Diff's page in Paseo's settings lists the keys for review comments in a section of their own, which says what Enter, Shift+Enter and Escape do while one's written", async ({
  app,
  page,
}) => {
  await app.openSettings();

  const title = "Keys for review comments";
  const section = around(page.locator("body"), title, "Discard the review");

  await expect(around(section, "Comment on the selected lines", "M")).toBeVisible();
  await expect(around(section, "Delete the comment", "Backspace")).toBeVisible();
  await expect(around(section, "Discard the review", "Shift+Backspace")).toBeVisible();
  await expect(section.getByText("Move into the diffs")).toHaveCount(0);

  await section.getByRole("button", { name: `About ${title}`, exact: true }).hover();

  await expect(
    page.getByText("Enter saves it, Shift+Enter starts a new line, and Escape cancels it"),
  ).toBeVisible();
});
