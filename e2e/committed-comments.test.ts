import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitOnBase,
  commitRow,
  commitTwice,
  comparisonBar,
  pickerRow,
  showTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, hunkBar, status } from "./keyboard";
import { countOn, writeChanged } from "./numbered";
import { box, button, line, row, selectLines } from "./panel";
import {
  comment,
  editor,
  expectBetween,
  expectUnder,
  openReview,
  pending,
  prompt,
  sendTo,
  startComment,
} from "./review";

// The button that starts a comment on the line the pointer is over.
const addComment = "Add review comment";

test("an added or unchanged line of the branch's committed diff is commented on as a line of HEAD, from its button, and a removed one has none", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "alpha", "Keep this");

  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");
  await expectBetween(page, "Keep this", "alpha", "bravo");
  await expect(button(page, "Review (2)")).toBeVisible();

  await line(page, "bravo").hover();

  await expect(button(page, addComment)).toHaveCount(0);
  expect(status(repository)).toBe("");
});

test("a line of a selected commit that HEAD is at is commented on, and shows the comments on it, and no line of a commit HEAD isn't at does, nor of what's new on the base", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitOnBase(repository, "fix-login", "base.txt", "landed\n");

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Add delta").click();

  await expect(line(page, "bravo")).toHaveCount(0);
  await expect(pending(page, "Why uppercase?")).toBeVisible();

  await comment(page, "delta", "Not needed");

  await expectUnder(page, "Not needed", "delta");
  await expect(button(page, "Review (2)")).toBeVisible();

  await commitRow(page, "COMMITS (2)", "Shout bravo").click();

  await expect(line(page, "bravo")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toHaveCount(0);

  await line(page, "BRAVO").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await heading(page, "NEW ON BASE (1)").click();

  await expect(fileBar(page, "COMMITTED base.txt")).toBeVisible();

  await line(page, "landed").hover();

  await expect(button(page, addComment)).toHaveCount(0);
});

test("no line of a comparison whose head isn't the worktree has a comment button, though the head is at HEAD's commit, nor shows the comments pending, which its files' rows don't count", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["branch", "same", "HEAD"]);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  await expect(
    row(page, "COMMITTED FILES (1)", "a.txt").getByLabel("1 pending comment", { exact: true }),
  ).toBeVisible();

  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "same").click();

  await expect(comparisonBar(page, "origin/main...same")).toBeVisible();
  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toHaveCount(0);

  await line(page, "BRAVO").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await showTab(page, "Files");

  await expect(row(page, "COMMITTED FILES (1)", "a.txt")).toBeVisible();
  await expect(page.getByLabel("1 pending comment", { exact: true })).toHaveCount(0);
  await expect(button(page, "Review (1)")).toBeVisible();
});

test("a line of a committed file the worktree has as a binary file since is commented on in HEAD, and sent as HEAD's line, while no line of one the index has as a binary file has a comment button", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "b.txt", "echo\n", "Add b");
  writeFile(repository, "a.txt", Buffer.from([0x00, 0x0a]));
  writeFile(repository, "b.txt", Buffer.from([0x00, 0x0a]));
  runGit(repository, ["add", "b.txt"]);

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (3)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await line(page, "echo").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await comment(page, "BRAVO", "Why uppercase?");
  await expectUnder(page, "Why uppercase?", "BRAVO");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();

  const lines = ["kept", "alpha", "BRAVO", "charlie", "delta"].map((content, index) => ({
    oldLineNumber: index + 1,
    newLineNumber: null,
    type: "context",
    content,
  }));

  await expect.poll(reviewer.sent).toStrictEqual([
    [
      prompt,
      {
        type: "review",
        mimeType: "application/paseo-review",
        cwd: expect.stringContaining("better-diff-"),
        mode: "uncommitted",
        baseRef: null,
        comments: [
          {
            filePath: "a.txt",
            side: "old",
            lineNumber: 3,
            body: "Why uppercase?",
            context: { hunkHeader: "@@ -1,5 +0,0 @@", targetLine: lines[2], lines },
          },
        ],
      },
    ],
  ]);
  expect(status(repository)).toBe(" M a.txt\nM  b.txt\n");
});

test("a run of unchanged lines with a line commented on shows in each diff that has it, committed or not, whether or not it's asked to", async ({
  app,
  page,
  repository,
}) => {
  writeChanged(repository, []);
  branchOff(repository);
  writeChanged(repository, [100]);
  commit(repository, "Change line 100");
  writeChanged(repository, [100, 150]);

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (1)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(line(page, "a 50")).toHaveCount(0);

  await countOn(page, 1, 96).click();
  await comment(page, "a 50", "And this?");
  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expect(line(page, "a 150 changed")).toBeVisible();
  await expectBetween(page, "And this?", "a 50", "a 51");

  await heading(page, "COMMITS (1)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expectBetween(page, "And this?", "a 50", "a 51");
  await expect(
    hunkBar(page, "a.txt").getByRole("button", { name: /unchanged lines?$/u }),
  ).toHaveCount(0);
});

test("the bar over lines selected in a committed diff of HEAD's, and the lines' menu, have Comment before Copy, which starts a comment on the lines, from the first that can be commented on", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await selectLines(page, "bravo", "charlie");

  const bar = page.getByRole("toolbar", { name: "Selection", exact: true });

  await expect(bar.getByRole("button")).toHaveCount(2);
  await expect(bar.getByRole("button").first()).toHaveAccessibleName("Comment");

  await bar.getByRole("button", { name: "Comment", exact: true }).click();
  await editor(page).fill("Why both?");
  await editor(page).press("Enter");

  await expect(pending(page, "Why both?")).toContainText("Lines 3–4");

  await line(page, "alpha").click({ button: "right" });

  await expect(page.getByRole("menu", { name: "a.txt" }).getByRole("menuitem")).toHaveText([
    "Comment",
    "Copy",
  ]);

  await page.keyboard.press("Escape");
  await line(page, "bravo").click({ button: "right" });

  await expect(page.getByRole("menu", { name: "a.txt" }).getByRole("menuitem")).toHaveText([
    "Copy",
  ]);
});

test("a committed file the uncommitted changes rename is commented on as they have it: the comment shows under its line in the renamed file's diff, is on that file, which the review lists it under, by its line there, and isn't counted on the committed file's row", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["mv", "a.txt", "b.txt"]);

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await startComment(page, "BRAVO");
  await editor(page).fill("Why uppercase?");
  await editor(page).press("Enter");

  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  await showTab(page, "Files");

  await expect(row(page, "COMMITTED FILES (1)", "a.txt")).toBeVisible();
  await expect(page.getByLabel("1 pending comment", { exact: true })).toHaveCount(0);

  const opened = await openReview(page, 1);

  await expect(opened.getByRole("list")).toHaveAccessibleName("b.txt");
  await expect(pending(opened, "Why uppercase?")).toContainText(/^3 staged\s*BRAVO/u);
  expect(status(repository)).toBe("R  a.txt -> b.txt\n");
});

test("a comment on lines selected in a committed diff of HEAD's, the last of which the uncommitted changes remove, starts in HEAD, as one on the same lines of the uncommitted diff does", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ndelta\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await selectLines(page, "alpha", "charlie");
  await page
    .getByRole("toolbar", { name: "Selection", exact: true })
    .getByRole("button", { name: "Comment", exact: true })
    .click();
  await editor(page).fill("Why both?");
  await editor(page).press("Enter");

  await expect(pending(page, "Why both?")).toContainText("Lines 2–4");

  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expectUnder(page, "Why both?", "charlie");
  await expect(pending(page, "Why both?")).toContainText("Lines 2–4");
});

test.describe("side by side", () => {
  // Wide enough for the shared daemon's Auto style to show diffs side by side.
  test.use({ viewport: { width: 2048, height: 720 } });

  test("a line of HEAD's in a committed diff is commented on on the diff's newer side, under that side, and not on its older side", async ({
    agents,
    app,
    page,
    repository,
  }) => {
    commitTwice(repository);

    await app.openPanel();

    await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

    await line(page, "alpha").first().hover();

    await expect(button(page, addComment)).toHaveCount(0);

    await line(page, "alpha").last().hover();
    await button(page, addComment).click();
    await editor(page).fill("Keep this");
    await editor(page).press("Enter");

    const older = await box(line(page, "alpha").first());
    const shown = await box(pending(page, "Keep this"));

    expect(shown.x).toBeGreaterThanOrEqual(older.x + older.width);

    const reviewer = await agents.start("Reviewer");

    await sendTo(page, await openReview(page, 1), "Reviewer");

    await expect
      .poll(reviewer.sent)
      .toMatchObject([
        [
          prompt,
          { comments: [{ filePath: "a.txt", side: "new", lineNumber: 2, body: "Keep this" }] },
        ],
      ]);
  });
});
