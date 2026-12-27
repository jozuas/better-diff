import { commit } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitRow,
  commitTwice,
  comparisonBar,
  pickerRow,
  showTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, status } from "./keyboard";
import { countOn, countOver, writeChanged } from "./numbered";
import { box, button, line, openFile, row, selectLines } from "./panel";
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
  unfinished,
} from "./review";

// The button that starts a comment on the line the pointer is over.
const addComment = "Add review comment";

test("an added or unchanged line of the branch's committed diff is commented on as a line of HEAD, from its button", async ({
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
  expect(status(repository)).toBe("");
});

test("a comment being written on a committed file asks in its box alone, and is set aside for one on another file, though the branch has no pull request and no comment is pending", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "b.txt", "bee\n", "Add bee");

  await app.openPanel();
  await openFile(page, "COMMITTED FILES (2)", "a.txt");
  await startComment(page, "delta");
  await page.keyboard.type("Half a thought");
  await page.keyboard.press("Escape");

  await expect(button(page, "Discard draft?")).toBeVisible();

  await openFile(page, "COMMITTED FILES (2)", "b.txt");
  await startComment(page, "bee");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("");

  await openFile(page, "COMMITTED FILES (2)", "a.txt");

  await expect(unfinished(page, "Half a thought")).toBeVisible();
  await expect(button(page, "Review (1)")).toBeVisible();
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

test("an unchanged line commented on shows in each diff that has it, committed or not, whether or not it's asked to, with three either side of it", async ({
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
  await expect(countOver(page, 47, 46)).toBeVisible();
  await expect(countOn(page, 1, 43)).toBeVisible();
});

test("the bar over lines selected in a committed diff of HEAD's, and the lines' menu, have Comment before Copy, which starts a comment on the lines, from the first, a removed one, to the last", async ({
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

  await expect(pending(page, "Why both?")).toContainText("Lines −3 to +4");

  await line(page, "alpha").click({ button: "right" });

  await expect(page.getByRole("menu", { name: "a.txt" }).getByRole("menuitem")).toHaveText([
    "Comment",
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
  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of b\.txt: “.+”3\s*BRAVO\s*Why/u,
  );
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

  test("a line of HEAD's in a committed diff is commented on on the diff's newer side, under that side, and not on the older side of a diff that goes from a commit after where the branch left its base", async ({
    agents,
    app,
    page,
    repository,
  }) => {
    commitTwice(repository);

    await app.openPanel();

    await showTab(page, "Commits");
    await commitRow(page, "COMMITS (2)", "Add delta").click();

    await expect(line(page, "bravo")).toHaveCount(0);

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
