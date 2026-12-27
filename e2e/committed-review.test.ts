import { commit } from "../test/commits";
import { writeFile } from "../test/repository";
import { branchOff, commitFile, commitRow, commitTwice, showTab, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, status } from "./keyboard";
import { button, group, line, openFile, row } from "./panel";
import {
  comment,
  committedLines,
  expectBetween,
  expectUnder,
  openReview,
  pending,
  prompt,
  review,
  sendTo,
} from "./review";

test("a comment made on a committed line is the line's, whichever diff it's made in: it shows under it in the uncommitted diff too, is counted once, on each of the file's rows, and is sent on HEAD's line, as of the branch against its base, where the branch added it, and else on the worktree's", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await showTab(page, "Files");

  await expect(
    row(page, "COMMITTED FILES (1)", "a.txt").getByLabel("1 pending comment", { exact: true }),
  ).toBeVisible();

  await showTab(page, "Commits");
  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expectUnder(page, "Why uppercase?", "BRAVO");
  await expect(button(page, "Review (1)")).toBeVisible();

  await comment(page, "alpha", "Keep this");

  await expectBetween(page, "Keep this", "alpha", "BRAVO");

  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expectBetween(page, "Keep this", "alpha", "bravo");

  await showTab(page, "Files");

  await expect(
    row(page, "COMMITTED FILES (1)", "a.txt").getByLabel("2 pending comments", { exact: true }),
  ).toBeVisible();

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);

  await expect(opened.getByRole("group", { name: "Pending review comment" })).toContainText([
    /^On line 3 of a\.txt: “.+”3\s*alpha/u,
    /^On line 4 of a\.txt: “.+”\+4\s*BRAVO/u,
  ]);

  await sendTo(page, opened, "Reviewer");

  const lines = [
    { oldLineNumber: null, newLineNumber: 1, type: "add", content: "first" },
    { oldLineNumber: 1, newLineNumber: 2, type: "context", content: "kept" },
    { oldLineNumber: 2, newLineNumber: 3, type: "context", content: "alpha" },
    { oldLineNumber: 3, newLineNumber: 4, type: "context", content: "BRAVO" },
  ];

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "uncommitted",
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 3,
            body: "Keep this",
            context: { hunkHeader: "@@ -1,3 +1,4 @@", targetLine: lines[2], lines },
          },
        ],
      },
      {
        mode: "base",
        baseRef: "origin/main",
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
});

test("a committed line the uncommitted changes remove is commented on in HEAD, and shows the comment under the removed line of the uncommitted diff", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "kept\nalpha\ncharlie\ndelta\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why uppercase?")).toContainText(/−3\s*BRAVO/u);
});

test("a comment on a line committed in a worktree that's clean since is listed under its file, marked as added and committed, and sent as of the branch against its base, by its name, with the lines around it in the branch's diff, under its hunk's header", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(opened.getByRole("list")).toHaveAccessibleName("a.txt");
  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of a\.txt: “.+”\+3\s*BRAVO/u,
  );

  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toHaveCount(0);

  await expect.poll(reviewer.sent).toStrictEqual([
    [
      prompt,
      {
        type: "review",
        mimeType: "application/paseo-review",
        cwd: expect.stringContaining("better-diff-"),
        mode: "base",
        baseRef: "origin/main",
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
  expect(status(repository)).toBe("");
});

test("a comment on uncommitted work stays in the review once the work's committed, shows under its line in the branch's diff, and is still sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "kept\nalpha\nbravo\ncharlie\n");
  branchOff(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  commit(repository, "Shout bravo");

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of a\.txt: “.+”\+3\s*BRAVO/u,
  );

  await sendTo(page, opened, "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [prompt, { mode: "base", comments: [{ filePath: "a.txt", side: "new", lineNumber: 3 }] }],
    ]);
});

test("a comment follows its committed line as HEAD moves, as by another commit that adds lines above it", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  commitFile(repository, "a.txt", "zero\nfirst\nkept\nalpha\nBRAVO\ncharlie\ndelta\n", "Add two");

  await expect(line(page, "zero")).toBeVisible();
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 5 of a\.txt: “.+”\+5\s*BRAVO/u,
  );
});

test("pressing a comment in the review opens a diff that has its line: an uncommitted one where one does, or else the branch's, with COMMITS's heading selected", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "b.txt", "one\ntwo\n", "Add b");
  writeFile(repository, "b.txt", "one\ntwo\nthree\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (3)").click();
  await showTab(page, "Files");
  await openFile(page, "COMMITTED FILES (2)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await openFile(page, "COMMITTED FILES (2)", "b.txt");
  await comment(page, "two", "Why two?");
  await showTab(page, "Commits");
  await uncommittedRow(page).click();

  await expect(fileBar(page, "MODIFIED b.txt")).toBeVisible();

  const opened = await openReview(page, 2);

  await opened.getByRole("button", { name: "Show line 3 of a.txt", exact: true }).click();

  await expect(review(page)).toBeHidden();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toBeInViewport();

  await showTab(page, "Files");

  await expect(group(page, "COMMITTED FILES (2)")).toHaveText([/^a\.txt/u, /^b\.txt/u]);

  const again = await openReview(page, 2);

  await again.getByRole("button", { name: "Show line 2 of b.txt", exact: true }).click();

  await expect(fileBar(page, "MODIFIED b.txt")).toBeVisible();
  await expect(pending(page, "Why two?")).toBeInViewport();
});

test("pressing a comment in the review opens none where neither the uncommitted changes nor the branch's diff has its line, as for a line of a commit in RECENT COMMITS", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "kept\nalpha\n");
  branchOff(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "RECENT COMMITS", "Start").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "alpha", "Why alpha?");

  await expectUnder(page, "Why alpha?", "alpha");

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why alpha?")).toContainText(/^On line 2 of a\.txt: “.+”2\s*alpha/u);
  await expect(opened.getByRole("button", { name: "Show line 2 of a.txt" })).toBeDisabled();
});
