import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test, withoutOtherAgents } from "./fixtures";
import { confirmButton, onPull, openEmptyReview, postAs, postQuestion } from "./posting";
import { agentItem, agentMenu, comment, messageBox, openReview, sendButton } from "./review";

test("a review of someone else's pull request goes to an agent by its own button alone", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await sendButton(opened).click();
  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([/^Reviewer/u, /^New agent/u]);
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect.poll(reviewer.sent).toHaveLength(1);
  await expect(opened).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});

test("the viewer's own pull request has no verdict, Enter sends its comments to an agent, and Post to #12… posts them", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: threadsRead({ threads: [], isOwn: true }) });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");

  const opened = await openReview(page, 1);
  const post = opened.getByRole("button", { name: "Post to #12…", exact: true });

  await expect(opened.getByRole("radiogroup")).toHaveCount(0);
  await expect(messageBox(opened)).toHaveAccessibleName("Message for the agent");
  await expect(messageBox(opened)).toBeFocused();
  await expect(sendButton(opened)).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);

  await post.click();
  await expect(postQuestion(opened)).toHaveText("Post 1 comment to octo/sample #12, as ada?");
  await confirmButton(opened).click();

  await expect(opened).toHaveCount(0);
  expect(pull.posts).toMatchObject([{ verdict: "COMMENT" }]);
});

test("with a message alone to the viewer's own pull request, Post to #12… is the review's one button, which Enter presses", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: threadsRead({ threads: [], isOwn: true }) });

  await app.openPanel();

  const opened = await openEmptyReview(page);
  const post = opened.getByRole("button", { name: "Post to #12…", exact: true });

  await expect(post).toBeDisabled();
  await expect(sendButton(opened)).toHaveCount(0);
  await expect(messageBox(opened)).toHaveAttribute("placeholder", "Message for pull request #12");
  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.type("Ready");
  await expect(post).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(postQuestion(opened)).toHaveText("Post the message to octo/sample #12, as ada?");
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.press("Enter");

  await expect(opened).toHaveCount(0);
  expect(pull.posts).toMatchObject([{ verdict: "COMMENT", comments: [], message: "Ready" }]);
});

test("a workspace without a pull request has neither verdict nor what posts the review, which goes to an agent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");

  const opened = await openReview(page, 1);

  await expect(opened.getByText("REVIEW · 1 comment", { exact: true })).toBeVisible();
  await expect(opened.getByRole("radiogroup")).toHaveCount(0);
  await expect(opened.getByRole("button", { name: /^Post/u })).toHaveCount(0);
  await sendButton(opened).click();
  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([/^Reviewer/u, /^New agent/u]);
});

for (const { state, said } of [
  { state: "merged", said: "It's merged already" },
  { state: "closed", said: "It's closed" },
] as const) {
  test.describe(`of a pull request that's ${state}`, () => {
    test("the question says that it is", async ({ app, page, repository }) => {
      commitTwice(repository);
      await onPull(page, { read: threadsRead({ threads: [], state }) });
      await app.openPanel();

      const opened = await openEmptyReview(page);

      await postAs(opened, "Approve", `Approve octo/sample #12, as ada?${said}`);
      await expect(opened).toHaveCount(0);
    });
  });
}

test.describe("on a host without agents", () => {
  withoutOtherAgents();

  test("the review of a pull request can still be posted", async ({ app, page, repository }) => {
    commitTwice(repository);

    const pull = await onPull(page);

    await app.openPanel();
    await comment(page, "BRAVO", "Why uppercase?");

    const opened = await openReview(page, 1);

    await expect(sendButton(opened)).toBeDisabled();
    await postAs(opened, "Comment", "Post 1 comment to octo/sample #12, as ada?");

    await expect(
      page.getByText("Posted 1 comment to pull request #12.", { exact: true }),
    ).toBeVisible();
    expect(pull.posts).toHaveLength(1);
  });
});
