import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { confirmPost, onPull, openEmptyReview, openMenu, pullItem, pullMenu } from "./posting";
import { agentItem, agentMenu, comment, messageBox, openReview, pending } from "./review";

test("the menu Send feedback opens has, after the agents and a line, the pull request, with Comment, Approve and Request changes, and starts on the first agent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");
  await openMenu(page, await openReview(page, 1));

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Reviewer/u,
    /^New agent/u,
    "Comment",
    "Approve",
    "Request changes",
  ]);
  await expect(agentMenu(page).getByRole("separator")).toHaveCount(2);
  await expect(pullMenu(page).getByRole("menuitem")).toHaveCount(3);
  await expect(pullMenu(page)).toContainText("Pull request #12");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
});

test("with nothing pending, the review of a pull request opens a menu without agents, which only approves", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await openMenu(page, await openEmptyReview(page));

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Comment/u,
    "Approve",
    /^Request changes/u,
  ]);
  await expect(pullItem(page, "Comment, Nothing to post")).toBeDisabled();
  await expect(pullItem(page, "Request changes, Nothing to post")).toBeDisabled();

  await confirmPost(page, "Approve", "Confirm: approve as ada?");

  await expect(page.getByText("Approved pull request #12.", { exact: true })).toBeVisible();
  expect(pull.posts).toMatchObject([
    { verdict: "APPROVE", comments: [], replies: [], message: "" },
  ]);
});

test("the menu starts on Comment though there's nothing to post, and keeps focus as the panel first lists the changes", async ({
  app,
  page,
  repository,
}) => {
  const list = await app.holdList();

  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await openMenu(page, await openEmptyReview(page));
  await expect(pullItem(page, "Comment, Nothing to post")).toBeFocused();
  list();

  await expect(button(page, "a.txt")).toBeAttached();
  await expect(pullItem(page, "Comment, Nothing to post")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(pullItem(page, "Approve")).toBeFocused();
});

test("a message alone can be posted, with any verdict", async ({ app, page, repository }) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();

  const opened = await openEmptyReview(page);

  await expect(messageBox(opened)).toHaveAttribute("placeholder", "Message for pull request #12");
  await messageBox(opened).fill("Looks odd");
  await openMenu(page, opened);
  await expect(pullItem(page, "Request changes")).toBeEnabled();
  await confirmPost(page, "Comment", "Confirm: post the message as ada?");

  await expect(
    page.getByText("Posted the message to pull request #12.", { exact: true }),
  ).toBeVisible();
  expect(pull.posts).toMatchObject([{ verdict: "COMMENT", comments: [], message: "Looks odd" }]);
});

test("the viewer's own pull request can be commented on, but not approved, nor have changes requested", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page, { read: threadsRead({ threads: [], isOwn: true }) });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await openMenu(page, await openReview(page, 1));

  await expect(pullItem(page, "Comment")).toBeEnabled();
  await expect(pullItem(page, "Approve, It's your own")).toBeDisabled();
  await expect(pullItem(page, "Request changes, It's your own")).toBeDisabled();
});

test("choosing a verdict asks for confirmation in its place, saying what's posted and who as, which another verdict or Escape takes back", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Why at the end?");

  const opened = await openReview(page, 2);

  await openMenu(page, opened);
  await pullItem(page, "Comment").click();

  const asking = pullItem(page, "Confirm: post 2 comments as ada?");

  await expect(asking).toBeFocused();
  await pullItem(page, "Request changes").click();
  await expect(asking).toHaveCount(0);
  await expect(pullItem(page, "Comment")).toBeVisible();
  await expect(pullItem(page, "Confirm: request changes with 2 comments as ada?")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toBeHidden();
  await expect(pending(opened, "Why uppercase?")).toBeVisible();
  await openMenu(page, opened);
  await expect(pullItem(page, "Request changes")).toBeVisible();
  expect(pull.posts).toStrictEqual([]);
});

test("a workspace without a pull request has no part of the menu for one", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");
  await openMenu(page, await openReview(page, 1));

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([/^Reviewer/u, /^New agent/u]);
  await expect(agentMenu(page).getByRole("group")).toHaveCount(0);
});
