import { commitAll, deleteFile, runGit, worktreeFile, writeFile } from "../test/repository";
import { branchOff, commitOnto, comparisonBar, pickerRow, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { heading } from "./keyboard";
import { button, openFile } from "./panel";
import {
  agentItem,
  agentMenu,
  answerWith,
  changeA,
  changeAAndB,
  comment,
  messageBox,
  openReview,
  pending,
  prompt,
  review,
  sendButton,
  sendTo,
} from "./review";

test("sending the review sends the pending comments to the agent chosen, as Paseo's own diff sends them, and they're pending no longer", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "bravo", "Was fine");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);

  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(review(page)).toBeHidden();
  await expect(page.getByRole("group", { name: "Pending review comment" })).toHaveCount(0);
  await expect(button(page, "Review (2)")).toBeHidden();

  const context = {
    hunkHeader: "@@ -1,4 +1,5 @@",
    lines: [
      { oldLineNumber: 1, newLineNumber: 1, type: "context", content: "kept" },
      { oldLineNumber: 2, newLineNumber: 2, type: "context", content: "alpha" },
      { oldLineNumber: 3, newLineNumber: null, type: "remove", content: "bravo" },
      { oldLineNumber: null, newLineNumber: 3, type: "add", content: "BRAVO" },
      { oldLineNumber: 4, newLineNumber: 4, type: "context", content: "charlie" },
      { oldLineNumber: null, newLineNumber: 5, type: "add", content: "delta" },
    ],
  };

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
            body: "Was fine",
            context: { ...context, targetLine: context.lines[2] },
          },
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 3,
            body: "Why uppercase?",
            context: { ...context, targetLine: context.lines[3] },
          },
        ],
      },
    ],
  ]);
});

test("the review sends the comments in the order it lists them, each file's together, by path, in the order of their lines, rather than the order they were made in", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "Second file");
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await comment(page, "delta", "Last line");
  await comment(page, "BRAVO", "First line");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 3);

  await expect(opened.getByRole("group", { name: "Pending review comment" })).toContainText([
    "First line",
    "Last line",
    "Second file",
  ]);

  await sendTo(page, opened, "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          { filePath: "a.txt", lineNumber: 3, body: "First line" },
          { filePath: "a.txt", lineNumber: 5, body: "Last line" },
          { filePath: "b.txt", lineNumber: 2, body: "Second file" },
        ],
      },
    ],
  ]);
});

test("the review is sent with the message written for the agent, Enter in it asking which agent to send it to as Send to agent… does, Shift+Enter starting a new line in it, and the message is empty again after", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(sendButton(opened)).toBeEnabled();

  await messageBox(opened).fill("  Fix these,");
  await messageBox(opened).press("Shift+Enter");
  await messageBox(opened).pressSequentially("then run the tests.");
  await messageBox(opened).press("Shift+Enter");
  await messageBox(opened).press("Enter");

  await expect(agentItem(page, "Reviewer")).toBeFocused();

  await answerWith(page, "Enter");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect
    .poll(reviewer.sent)
    .toMatchObject([[{ type: "text", text: "Fix these,\nthen run the tests." }, {}]]);

  await comment(page, "delta", "Not needed");

  await expect(messageBox(await openReview(page, 1))).toHaveValue("");
});

test("a comment on a file of the uncommitted changes can't be pressed in the review while the head is another than the worktree, as Files doesn't list the file then", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitOnto(repository, "refs/heads/feature", "origin/main", "Feature work");
  writeFile(repository, "a.txt", "a\nBRAVO\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await showTab(page, "Commits");
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "feature").click();

  await expect(comparisonBar(page, "origin/main...feature")).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(opened.getByRole("button", { name: "Show line 2 of a.txt" })).toBeDisabled();
  expect(runGit(repository, ["status", "--porcelain"])).toBe(" M a.txt\n");
});

test("comments on a file that's gone stay pending, listed as no longer in its diffs, with what's left to do with them, and aren't sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\ntwo\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "two", "Not needed");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");

  deleteFile(repository, "b.txt");

  await expect(heading(page, "UNTRACKED FILES (1)")).toBeHidden();

  const opened = await openReview(page, 2);

  await expect(pending(opened, "Not needed")).toContainText(
    "No longer in its diffs: delete it, as it can't be sent",
  );
  await expect(opened.getByRole("button", { name: "Show line 2 of b.txt" })).toBeDisabled();

  await sendTo(page, opened, "Reviewer");

  await expect(
    page.getByText(
      "Feedback sent to Reviewer. 1 comment wasn't, as its line is no longer in its diffs.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(pending(opened, "Not needed")).toBeVisible();
  await expect(pending(opened, "Why uppercase?")).toBeHidden();
  await expect
    .poll(reviewer.sent)
    .toMatchObject([[prompt, { comments: [{ body: "Why uppercase?" }] }]]);

  await sendTo(page, opened, "Reviewer");

  await expect(
    page.getByText("Nothing was sent. 1 comment wasn't, as its line is no longer in its diffs.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(reviewer.sent()).toHaveLength(1);
});

test("the review is sent once at a time: while it's sent, which the review says, Send to agent… is disabled, and Enter does nothing, though the review is closed and opened again, and a message changed meanwhile stays", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const sends = await app.holdSends();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await expect(sendButton(opened)).toBeEnabled();

  await messageBox(opened).fill("Fix this.");
  await messageBox(opened).press("Enter");

  await expect(agentItem(page, "Reviewer")).toBeFocused();

  await answerWith(page, "Enter");

  await expect.poll(sends.held).toBe(1);

  await messageBox(opened).press("Enter");
  await messageBox(opened).fill("Fix this, and test it.");

  await expect(agentMenu(page)).toBeHidden();

  await page.keyboard.press("Escape");

  const reopened = await openReview(page, 1);

  await expect(reopened.getByText("Sending to the agent…", { exact: true })).toBeVisible();
  await expect(sendButton(reopened)).toBeDisabled();

  sends.release();

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [{ type: "text", text: "Fix this." }, { comments: [{ body: "Why uppercase?" }] }],
    ]);
  expect(sends.held()).toBe(1);

  await comment(page, "delta", "Not needed");

  await expect(messageBox(await openReview(page, 1))).toHaveValue("Fix this, and test it.");
});

test("comments on a partly staged file are sent with their lines' numbers in HEAD and the worktree, as Paseo's own diff numbers them", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const head = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

  writeFile(repository, "a.txt", `${head.join("\n")}\n`);
  commitAll(repository);
  writeFile(repository, "a.txt", `zero\n${head.join("\n")}\n`);
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", `minus\nzero\n${head.join("\n").replace("nine", "NINE")}\n`);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await comment(page, "zero", "Why zero?");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "nine", "Keep nine");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);

  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            side: "old",
            lineNumber: 9,
            body: "Keep nine",
            context: { hunkHeader: "@@ -6,5 +8,5 @@", targetLine: { content: "nine" } },
          },
          {
            side: "new",
            lineNumber: 2,
            body: "Why zero?",
            context: { hunkHeader: "@@ -1,3 +2,4 @@", targetLine: { content: "zero" } },
          },
        ],
      },
    ],
  ]);
  expect(runGit(repository, ["show", "HEAD:a.txt"]).split("\n")[8]).toBe("nine");
  expect(worktreeFile(repository, "a.txt")?.toString().split("\n")[1]).toBe("zero");
});
