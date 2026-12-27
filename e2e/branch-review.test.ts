import { runGit, writeFile } from "../test/repository";
import { startedAgentsSent } from "./agents";
import { commitFile, commitRow, commitTwice, comparisonBar, pressOn, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar } from "./keyboard";
import { button, openFile } from "./panel";
import {
  comment,
  confirmDelete,
  messageBox,
  openReview,
  pending,
  prompt,
  restoreButton,
  review,
  sendTo,
} from "./review";

test("comments on lines the branch committed go to the agent as a review of the branch against its base, beside the one of the uncommitted changes, in the one message, though it waits for a turn to end, or starts a new agent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\necho\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await comment(page, "delta", "Why delta?");
  await comment(page, "echo", "Why echo?");

  const busy = await agents.startWorking("Busy");

  await sendTo(page, await openReview(page, 2), "Busy");

  await expect(
    page.getByText("Feedback queued for Busy until its turn ends.", { exact: true }),
  ).toBeVisible();

  busy.finish();

  const sent = [
    prompt,
    {
      mode: "uncommitted",
      baseRef: null,
      comments: [{ lineNumber: 6, body: "Why echo?", context: { targetLine: { type: "add" } } }],
    },
    {
      mode: "base",
      baseRef: "origin/main",
      comments: [{ lineNumber: 5, body: "Why delta?", context: { targetLine: { type: "add" } } }],
    },
  ];

  await expect.poll(busy.sent).toMatchObject([sent]);

  await restoreButton(page).click();
  await sendTo(page, await openReview(page, 2), "New agent");

  await expect(page.getByText("Feedback sent to a new agent.", { exact: true })).toBeVisible();
  await expect.poll(() => startedAgentsSent(repository)).toMatchObject([sent]);
});

test("a base kept for the branch in one tab is the one a review sent from another is of the branch against, with only the lines it has added since it left that, whatever the tab it's sent from compares with", async ({
  agents,
  app,
  otherDevice,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["branch", "next", "HEAD~1"]);
  runGit(repository, ["branch", "start", "origin/main"]);

  const other = otherDevice.page;

  await app.openPanel();
  await showTab(page, "Commits");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");
  await pressOn(page, "origin/main", "start", "Enter");

  await expect(comparisonBar(page, "start...fix-login")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Why delta?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 2);
  const listed = opened.getByRole("group", { name: "Pending review comment" });

  await expect(listed).toContainText([
    /^On line 3 of a\.txt\+3\s*BRAVO/u,
    /^On line 5 of a\.txt\+5\s*delta/u,
  ]);

  await pressOn(other, "origin/main", "next", "Shift+Enter");
  await expect(comparisonBar(other, "next...fix-login")).toBeVisible();

  await expect(listed).toContainText([
    /^On line 3 of a\.txt3\s*BRAVO/u,
    /^On line 5 of a\.txt\+5\s*delta/u,
  ]);

  await sendTo(page, opened, "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [
        prompt,
        { mode: "uncommitted", comments: [{ lineNumber: 3, body: "Why uppercase?" }] },
        { mode: "base", baseRef: "next", comments: [{ lineNumber: 5, body: "Why delta?" }] },
      ],
    ]);
  await expect(comparisonBar(page, "start...fix-login")).toBeVisible();
});

test("without a base, a comment on a committed line is sent as one on a line the uncommitted changes leave as it is", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitFile(repository, "a.txt", "kept\nalpha\n", "Start");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "RECENT COMMITS", "Start").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "alpha", "Why alpha?");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "uncommitted",
        baseRef: null,
        comments: [{ lineNumber: 2, context: { targetLine: { type: "context" } } }],
      },
    ],
  ]);
});

test("the review lists comments on lines the branch added after the others, under their files again, by their lines in HEAD, and among the others, while it's open, within a second or so of the base having the lines too", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");
  writeFile(repository, "b.txt", "one\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "first", "Why first?");
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "one", "Why one?");

  const opened = await openReview(page, 3);
  const listed = opened.getByRole("group", { name: "Pending review comment" });

  await expect(listed).toContainText([
    /^On line 1 of a\.txt\+1\s*first\s*uncommitted\s*Why first\?/u,
    /^On line 1 of b\.txt\+1\s*one\s*uncommitted\s*Why one\?/u,
    /^On line 3 of a\.txt\+3\s*BRAVO\s*Why uppercase\?/u,
  ]);
  await expect(opened.getByText("a.txt", { exact: true })).toHaveCount(2);

  runGit(repository, ["update-ref", "refs/remotes/origin/main", "HEAD"]);

  await expect(listed).toContainText([
    /^On line 1 of a\.txt\+1\s*first\s*uncommitted\s*Why first\?/u,
    /^On line 4 of a\.txt4\s*BRAVO\s*Why uppercase\?/u,
    /^On line 1 of b\.txt\+1\s*one\s*uncommitted\s*Why one\?/u,
  ]);
  await expect(opened.getByText("a.txt", { exact: true })).toHaveCount(1);
});

test("N goes on to comments on lines the branch added by their files' lines, as to any, and the arrow down in the review after the others, as it lists them, and deleting one there asks first", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");
  writeFile(repository, "b.txt", "one\n");

  await app.openPanel();

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "first", "Why first?");
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "one", "Why one?");
  await button(page, "b.txt").focus();
  await page.keyboard.press("n");

  await expect(pending(page, "Why one?")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Why first?")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Why one?")).toBeFocused();

  await page.keyboard.press("Shift+N");

  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  await expect(pending(opened, "Why one?")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(pending(opened, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("Backspace");

  await expect(confirmDelete(pending(opened, "Why uppercase?"))).toBeVisible();

  await page.keyboard.press("Backspace");

  await expect(pending(opened, "Why uppercase?")).toHaveCount(0);
  await expect(pending(opened, "Why one?")).toBeFocused();
});
