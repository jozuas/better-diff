import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import { hunkBar } from "./keyboard";
import {
  changeLines,
  countAtEnd,
  countOn,
  countOver,
  counts,
  endBar,
  hideAtEnd,
  hideOn,
} from "./numbered";
import { box, line, openFile } from "./panel";
import {
  comment,
  editor,
  expectBetween,
  openReview,
  pending,
  prompt,
  review,
  sendTo,
} from "./review";

// The count on the second hunk's bar of the three unchanged lines left out above it, after the first
// hunk, which shows them.
function threeLeftOut(page: Page): Locator {
  return hunkBar(page, "a.txt", 2).getByRole("button", { name: "3 unchanged lines", exact: true });
}

// The unchanged lines 104 to 106 the hunks of changes to lines 100 and 110 leave out between them.
function around(number: number) {
  return { oldLineNumber: number, newLineNumber: number, type: "context", content: `a ${number}` };
}

test("an unchanged line outside the hunks, while it shows, is commented on as a hunk's is, from its button or its menu, and the comment's sent with the unchanged lines around it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100, 110]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await threeLeftOut(page).click();
  await comment(page, "a 105", "Update this too");

  await expectBetween(page, "Update this too", "a 105", "a 106");

  await line(page, "a 104").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Comment", exact: true }).click();

  await expect(editor(page)).toBeFocused();

  await editor(page).fill("And this");
  await editor(page).press("Enter");

  await expectBetween(page, "And this", "a 104", "a 105");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);

  await expect(pending(opened, "Update this too")).toContainText(/105\s*a 105/u);

  await sendTo(page, opened, "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 104,
            body: "And this",
            context: {
              hunkHeader: "@@ -104,3 +104,3 @@",
              targetLine: around(104),
              lines: [around(104), around(105), around(106)],
            },
          },
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 105,
            body: "Update this too",
            context: { hunkHeader: "@@ -104,3 +104,3 @@", targetLine: around(105) },
          },
        ],
      },
    ],
  ]);
});

test("the unchanged lines around a line commented on show, though they aren't asked to, as once the file's opened again after Paseo reloads, from the review, which shows the comment there", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100, 110]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await threeLeftOut(page).click();
  await comment(page, "a 105", "Update this too");
  writeFile(repository, "b.txt", "b\n");
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await page.reload();

  const opened = await openReview(page, 1);

  await opened.getByRole("button", { name: "Show line 105 of a.txt", exact: true }).click();

  await expect(review(page)).toBeHidden();
  await expect(pending(page, "Update this too")).toBeInViewport();

  await expectBetween(page, "Update this too", "a 105", "a 106");
  await expect(threeLeftOut(page)).toBeHidden();
  await expect(line(page, "a 96")).toBeHidden();
});

// Changes line 100 and comments on line 50, of the 96 before the change's hunk, which it shows.
async function commentOn50(app: App, page: Page, repository: string): Promise<void> {
  changeLines(repository, [100]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await countOn(page, 1, 96).click();
  await comment(page, "a 50", "Update this too");
}

test("a comment on a line outside the hunks leaves the rest of its run shown once it's been, until the run's hidden, which leaves the line, with three either side, and what's left out over them, and under them, each shows where it's left out", async ({
  app,
  page,
  repository,
}) => {
  await commentOn50(app, page, repository);

  await expect(counts(page)).toHaveCount(1);

  await hunkBar(page, "a.txt").hover();
  await hideOn(page, 1, 89).click();

  await expect(countOn(page, 1, 43)).toBeVisible();
  await expect(counts(page)).toHaveCount(3);
  await expect(line(page, "a 47")).toBeVisible();
  await expect(line(page, "a 53")).toBeVisible();
  await expectBetween(page, "Update this too", "a 50", "a 51");

  await countOn(page, 1, 43).click();

  await expect(line(page, "a 54")).toHaveCount(1);
  await expect(line(page, "a 96")).toHaveCount(1);
  await expect(counts(page)).toHaveCount(2);

  // With those shown, there's enough under the line for the view to scroll it back to where it was.
  await countOver(page, 47, 46).scrollIntoViewIfNeeded();

  const before = await box(line(page, "a 50"));

  await countOver(page, 47, 46).click();

  await expect(line(page, "a 46")).toBeInViewport();
  await expect(counts(page)).toHaveCount(1);

  const after = await box(line(page, "a 50"));

  expect(after.y).toBe(before.y);
});

test("showing only the hunks again leaves a line commented on outside them, with three either side, and nothing hides those: E does nothing once they're all that shows over a hunk", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100, 110]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await threeLeftOut(page).click();
  await comment(page, "a 105", "Keep this");
  await line(page, "a 110 changed").hover();

  await expect(page.getByRole("button", { name: "Discard Hunk" }).last()).toHaveCSS("opacity", "1");
  await expect(
    hunkBar(page, "a.txt", 2).getByRole("button", { name: /unchanged lines?$/u }),
  ).toHaveCount(0);

  await hunkBar(page, "a.txt", 2).focus();
  await page.keyboard.press("e");
  await page.keyboard.press("Shift+E");

  await expect(line(page, "a 200")).toBeVisible();

  await page.keyboard.press("Shift+E");

  await expect(line(page, "a 200")).toBeHidden();
  await expect(line(page, "a 104")).toBeVisible();
  await expect(line(page, "a 105")).toBeVisible();
  await expect(line(page, "a 106")).toBeVisible();
});

test("a line commented on after the last hunk shows with three either side once the lines there are hidden, by the bar at the diff's end or as only the hunks show, and stays in place as those after it show, or don't", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await countAtEnd(page, 97).click();
  await comment(page, "a 150", "Keep this");
  await line(page, "a 100 changed").hover();
  await page.getByRole("button", { name: "Show entire file", exact: true }).click();
  await expect(line(page, "a 50")).toBeVisible();
  await page.getByRole("button", { name: "Show only modified hunks", exact: true }).click();

  await expect(line(page, "a 50")).toBeHidden();
  await expect(countOver(page, 147, 43)).toBeVisible();
  await expect(countAtEnd(page, 47)).toBeVisible();
  await expectBetween(page, "Keep this", "a 150", "a 151");

  await countAtEnd(page, 47).scrollIntoViewIfNeeded();

  const before = await box(line(page, "a 150"));

  await countAtEnd(page, 47).click();

  await expect(line(page, "a 154")).toBeInViewport();

  const after = await box(line(page, "a 150"));

  expect(after.y).toBe(before.y);

  await endBar(page).hover();
  await hideAtEnd(page, 47).click();

  await expect(line(page, "a 154")).toHaveCount(0);
  await expect(line(page, "a 153")).toBeVisible();
});
