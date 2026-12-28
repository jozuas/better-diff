import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { showTab } from "./commits";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import { cutting } from "./messages";
import { button } from "./panel";
import {
  confirmButton,
  notice,
  openEmptyReview,
  postAs,
  postButton,
  postQuestion,
  verdictOption,
} from "./posting";
import {
  agentItem,
  agentMenu,
  comment,
  editor,
  messageBox,
  openReview,
  pending,
  review,
  sendButton,
  unfinished,
} from "./review";
import { buttonIn, pendingReply, reply, replyEditor, threadOf, unfinishedReply } from "./threads";

test("two devices that post the same review at once post it once", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const pages = [page, otherDevice.page];

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await Promise.all(
    pages.map(async (each) => {
      await postButton(await openReview(each, 1)).click();
      await expect(postQuestion(review(each))).toHaveText(
        `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
      );
      await expect(confirmButton(review(each))).toBeEnabled();
    }),
  );
  await Promise.all(
    pages.map(async (each) => {
      await confirmButton(review(each)).click();
    }),
  );

  await Promise.all(
    pages.map(async (each) => {
      await expect(pending(each, "Not needed")).toHaveCount(0);
      await each.keyboard.press("Escape");
      await showTab(each, "Commits");
      await expect(threadSaying(each, viewer, "Not needed")).toBeVisible();
    }),
  );
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Not needed" }] },
  ]);
});

test("two devices that approve at once approve once, and neither says that it didn't get there", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const pages = [page, otherDevice.page];

  await openDiscussed(page, app, pull);
  await otherDevice.app.openPanel();
  await Promise.all(
    pages.map(async (each) => {
      const opened = await openEmptyReview(each);

      await verdictOption(opened, "Approve").click();
      await postButton(opened, "Approve").click();
      await expect(confirmButton(opened, "Approve")).toBeEnabled();
    }),
  );

  const release = await pull.hold("submitPullRequestReview");

  await Promise.all(
    pages.map(async (each) => {
      await confirmButton(review(each), "Approve").click();
    }),
  );
  await pull.askedFor("submitPullRequestReview");
  await release();

  await Promise.all(
    pages.map(async (each) => {
      await expect(
        each
          .getByText(
            /^(?:Approved pull request #12\.|Your review got to pull request #12: approved\.)$/u,
          )
          .first(),
      ).toBeVisible();
      await expect(each.getByText(/didn't get|othing was posted/u)).toHaveCount(0);
    }),
  );
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "APPROVED" },
  ]);
});

// Starts an edit of the pending comment that has it say something else.
async function edit(page: Page, said: string, body: string): Promise<void> {
  await buttonIn(pending(page, said), "Edit review comment").click();
  await editor(page).fill(body);
}

test("a review isn't posted where another device has edited a comment of it meanwhile, which is still pending as it says now", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");

  const release = await pull.hold("addPullRequestReview");
  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", `Post 1 comment to ${pull.repository} #12, as ${viewer}?`);
  await pull.askedFor("addPullRequestReview");
  await edit(other, "Not needed", "Needed after all");
  await button(other, "Save review comment").click();
  await expect(pending(opened, "Needed after all")).toBeVisible();
  await release();

  await expect(notice(opened, "changed meanwhile")).toBeVisible();
  await expect(pending(opened, "Needed after all")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);
});

test("the menu of agents closes as another device posts the review, with focus in the message, and it goes to none of them", async ({
  agents,
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();

  const reviewer = await agents.start("Reviewer");
  const release = await pull.hold("submitPullRequestReview");
  const opened = await openReview(other, 1);

  await sendButton(opened).click();
  await expect(agentItem(other, "Reviewer")).toBeVisible();
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
  );
  await pull.askedFor("submitPullRequestReview");

  await expect(agentMenu(other)).toHaveCount(0);
  await expect(notice(opened, "Posting to #12\u2026")).toBeVisible();
  await expect(sendButton(opened)).toBeDisabled();
  await expect(messageBox(opened)).toBeFocused();

  await release();

  await expect(notice(opened, "It got there: posted 1 comment.")).toBeVisible();
  await expect(agentMenu(other)).toHaveCount(0);
  expect(reviewer.sent()).toStrictEqual([]);
  expect(await pull.reviews()).toHaveLength(2);
});

test("an edit another device has started of a comment that's posted since goes on as a new one on its line", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");
  await edit(other, "Not needed", "Said too late");
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
  );
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();

  await expect(button(other, "Save review comment")).toHaveText("Add comment");
  await expect(editor(other)).toHaveValue("Said too late");
  await expect(button(other, "Review")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Not needed" }] },
  ]);
});

test("an edit saved on a device that can't reach the host, of a comment or a reply that's posted meanwhile, is kept unfinished where that was, which it says there", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const connection = await cutting(other);
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await reply(page, "bob", "So it's heard");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");
  await expect(pendingReply(other, "So it's heard")).toBeVisible();

  await connection.cut();
  await buttonIn(pendingReply(other, "So it's heard"), "Edit reply").click();
  await replyEditor(other).fill("So it's seen");
  await button(other, "Save reply").click();
  await edit(other, "Not needed", "Not needed, as of today");
  await button(other, "Save review comment").click();
  await expect(pending(other, "Not needed, as of today")).toBeVisible();
  await postAs(
    await openReview(page, 2),
    "Comment",
    `Post 1 comment and 1 reply to ${pull.repository} #12, as ${viewer}?`,
  );
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();
  connection.mend();

  // What's written meanwhile is sent some seconds after Paseo's connected again.
  const reconnecting = { timeout: 30_000 };

  await expect(
    other.getByText(
      /^Your edit is kept, unfinished: the (?:comment|reply) was posted meanwhile\.$/u,
    ),
  ).toBeVisible(reconnecting);
  await expect(unfinished(other, "Not needed, as of today")).toBeVisible();
  await expect(unfinishedReply(threadOf(other, "bob"), "So it's seen")).toBeVisible();
  await expect(unfinished(page, "Not needed, as of today")).toBeVisible(reconnecting);
  await expect(unfinishedReply(threadOf(page, "bob"), "So it's seen")).toBeVisible(reconnecting);
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "So it's heard" }, { body: "Not needed" }] },
  ]);
});
