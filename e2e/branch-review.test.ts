import { writeFile } from "../test/repository";
import { startedAgentsSent } from "./agents";
import { commitFile, commitRow, commitTwice, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar } from "./keyboard";
import { button } from "./panel";
import { comment, openReview, prompt, sendTo } from "./review";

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

  await button(page, "Restore sent review").click();
  await sendTo(page, await openReview(page, 2), "New agent");

  await expect(page.getByText("Feedback sent to a new agent.", { exact: true })).toBeVisible();
  await expect.poll(() => startedAgentsSent(repository)).toMatchObject([sent]);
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
