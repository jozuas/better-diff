import { deleteFile, makeExecutable, runGit, writeFile } from "../test/repository";
import { branchOff, commitFile, commitTwice, saying, showTab, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, modeBar, status } from "./keyboard";
import { box, button, line } from "./panel";
import {
  comment,
  committedLines,
  expectBetween,
  isBetween,
  openReview,
  originalLines,
  pending,
  prompt,
  review,
  sendTo,
} from "./review";

// The lines of `a.txt` as commitTwice commits it, each unchanged, as a review of the uncommitted
// changes sends them around one.
const unchangedLines = ["kept", "alpha", "BRAVO", "charlie", "delta"].map((content, index) => ({
  oldLineNumber: index + 1,
  newLineNumber: index + 1,
  type: "context",
  content,
}));

test("a comment on a file only its branch has waits as another's checked out, listed as one that can't be sent, and is back under its line once its own is", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "b.txt", "one\ntwo\nthree\n");
  await app.openPanel();

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();

  await comment(page, "two", "Why two?");
  runGit(repository, ["checkout", "--quiet", "main"]);

  await expect(fileBar(page, "COMMITTED b.txt")).toHaveCount(0);

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why two?")).toContainText(
    "No longer in its diffs, so it can't be sent",
  );

  await page.keyboard.press("Escape");
  runGit(repository, ["checkout", "--quiet", "fix-login"]);

  await expect(fileBar(page, "COMMITTED b.txt")).toBeVisible();
  await expectBetween(page, "Why two?", "two", "three");
});

test("a comment on a committed line of a file whose uncommitted changes show none of its lines, as one moved without git, is listed and sent on its line as they have the file, and pressed in the review, shows under it in their diff, under its label", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  deleteFile(repository, "a.txt");
  writeFile(repository, "b.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\n");

  await app.openPanel();

  await expect(page.getByRole("heading", { name: "MODIFIED a.txt → b.txt" })).toBeVisible();

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(opened.getByRole("list")).toHaveAccessibleName("b.txt");
  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of b\.txt: “.+”3\s*BRAVO/u,
  );

  await opened.getByRole("button", { name: "Show line 3 of b.txt", exact: true }).click();

  await expect(page.getByRole("heading", { name: "MODIFIED a.txt → b.txt" })).toBeVisible();
  await expect(saying(page, "Renamed")).toBeVisible();
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            filePath: "b.txt",
            side: "new",
            lineNumber: 3,
            body: "Why uppercase?",
            context: {
              hunkHeader: "@@ -1,5 +1,5 @@",
              targetLine: unchangedLines[2],
              lines: unchangedLines,
            },
          },
        ],
      },
    ],
  ]);
  expect(status(repository)).toBe(" D a.txt\n?? b.txt\n");
});

test("a comment on a committed line of a file whose uncommitted changes only change its mode shows under it in their diff, under the mode change's bar, and is listed as committed, and sent as of the branch", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  makeExecutable(repository, "a.txt");

  await app.openPanel();

  await expect(modeBar(page, "a.txt")).toBeVisible();
  await expect(line(page, "BRAVO")).toHaveCount(0);

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  const bar = await box(modeBar(page, "a.txt"));
  const first = await box(line(page, "kept"));

  expect(first.y).toBeGreaterThan(bar.y);

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(opened.getByRole("list")).toHaveAccessibleName("a.txt");
  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of a\.txt: “.+”\+3\s*BRAVO/u,
  );

  await sendTo(page, opened, "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "base",
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 3,
            body: "Why uppercase?",
            context: {
              hunkHeader: "@@ -1,4 +1,5 @@",
              targetLine: committedLines[3],
              lines: committedLines,
            },
          },
        ],
      },
    ],
  ]);
  expect(status(repository)).toBe(" M a.txt\n");
});

test("a comment shows under its committed line as the uncommitted changes change, within a second or so, and one made on a committed line then is on the line the worktree has it at now", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "charlie", "Why charlie?");
  writeFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why charlie?")).toContainText(
    /^On line 5 of a\.txt: “.+”5\s*charlie/u,
  );

  await page.keyboard.press("Escape");

  await expect(review(page)).toBeHidden();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect
    .poll(async () => {
      const between = await isBetween(page, "Why charlie?", "charlie", "delta");

      return between;
    })
    .toBe(true);

  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 2), "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [
        prompt,
        { mode: "uncommitted", comments: [{ lineNumber: 5, body: "Why charlie?" }] },
        { mode: "base", comments: [{ lineNumber: 3, body: "Why uppercase?" }] },
      ],
    ]);
});

test("a comment on an unchanged line of a file whose uncommitted changes are discarded stays in the review, shows under its committed line, and is still sent, while one on a line they added is on the line before it, as that's been removed since", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\necho\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await comment(page, "charlie", "Keep charlie");
  await comment(page, "echo", "Why echo?");
  await button(page, "Discard a.txt").click();
  await button(page, "Confirm discard?").click();

  await expect(saying(page, "No uncommitted changes")).toBeVisible();
  expect(status(repository)).toBe("");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);

  await expect(pending(opened, "Keep charlie")).toContainText(
    /^On line 4 of a\.txt: “.+”4\s*charlie/u,
  );
  await expect(pending(opened, "Why echo?")).toContainText(
    /^On line 5 of a\.txt: “Why echo\?”\. Its line's been removed since\+5\s*delta/u,
  );
  await expect(pending(opened, "Why echo?")).toContainText("Its line's been removed since");

  await page.keyboard.press("Escape");
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expectBetween(page, "Keep charlie", "charlie", "delta");
  await expect(originalLines(pending(page, "Why echo?"))).toHaveText("echo");

  await sendTo(page, await openReview(page, 2), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 4,
            body: "Keep charlie",
            context: {
              hunkHeader: "@@ -1,5 +1,5 @@",
              targetLine: unchangedLines[3],
              lines: unchangedLines,
            },
          },
        ],
      },
      {
        mode: "base",
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 5,
            body: "Why echo?\n\nIts line's been removed since. It was made on:\n\n    echo",
          },
        ],
      },
    ],
  ]);
});
