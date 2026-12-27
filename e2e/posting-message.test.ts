import type { Locator, Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { reviewKey } from "../test/review-writes";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { confirmButton, onPull, openEmptyReview, postQuestion } from "./posting";
import type { OnPull } from "./posting";
import {
  agentItem,
  agentMenu,
  comment,
  listedUnder,
  messageBox,
  openReview,
  review,
  sendButton,
  sendTo,
} from "./review";
import { reply } from "./threads";
import { metadataSetter } from "./workspace-metadata";

const onBravo: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 3 }] };

// Gives the branch a pull request of ada's own, who reads it, with a thread on the line `BRAVO`.
async function onOwnPull(page: Page): Promise<OnPull> {
  const threads = [pullThread({ comments: [threadComment({ author: "grace" })] })];

  const pull = await onPull(page, {
    read: threadsRead({ threads, isOwn: true }),
    threadPlaces: [["t1", onBravo]],
  });

  return pull;
}

function postTo12(opened: Locator): Locator {
  return opened.getByRole("button", { name: "Post to #12\u2026", exact: true });
}

test("a message written to the pull request stays for it, and Enter posts it there, though a comment that would go to an agent is made since, until it's emptied", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onOwnPull(page);

  await app.openPanel();

  const reviewer = await agents.start("Reviewer");
  const opened = await openEmptyReview(page);

  await expect(opened.getByText("To #12", { exact: true })).toBeVisible();
  await messageBox(opened).fill("Thanks, all in");
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  await comment(page, "BRAVO", "Why uppercase?");
  await openReview(page, 1);

  await expect(opened.getByText("To #12", { exact: true })).toBeVisible();

  await messageBox(opened).fill("");

  await expect(opened.getByText("To an agent", { exact: true })).toBeVisible();
  await expect(messageBox(opened)).toHaveAccessibleName("Message for the agent");

  await page.keyboard.type("Please look");
  await expect(opened.getByText("To an agent", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(agentMenu(page)).toBeVisible();
  await expect(agentMenu(page)).not.toContainText("With your message");
  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);

  await postTo12(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    "Post 1 comment and the message to octo/sample #12, as ada?With your message to an agent",
  );
  await expect(confirmButton(opened)).toBeEnabled();
  expect(pull.posts).toStrictEqual([]);
  expect(reviewer.sent()).toStrictEqual([]);
});

test("Enter in a message written to the pull request asks to post it, with a comment made since, once Paseo reloads too, and the menu of agents says whom it's to, and which reply stays", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onOwnPull(page);

  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await messageBox(await openEmptyReview(page)).fill("Thanks, all in");
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await comment(page, "BRAVO", "Why uppercase?");
  await reply(page, "grace", "Renamed it");
  await page.reload();

  const opened = await openReview(page, 2);

  await messageBox(opened).press("Enter");
  await expect(postQuestion(opened)).toHaveText(
    "Post 1 comment, 1 reply and the message to octo/sample #12, as ada?",
  );
  await expect(agentMenu(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(postQuestion(opened)).toHaveCount(0);
  await sendButton(opened).click();
  await expect(agentMenu(page)).toHaveAccessibleDescription(
    "With your message to #12 1 reply stays pending for #12",
  );
  await agentItem(page, "Reviewer").click();

  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(JSON.stringify(reviewer.sent())).toContain("Thanks, all in");
  await expect(button(page, "Review (1)")).toBeVisible();
});

test("a message written to the pull request doesn't go to an agent with the review once the branch has none, and stays listed in that", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await messageBox(opened).fill("Reads well, ada");
  await expect(opened.getByText("To #12", { exact: true })).toBeVisible();

  pull.close();
  await page.reload();
  await openReview(page, 1);

  const left = listedUnder(opened, "For #12, which this branch doesn't have now").getByRole(
    "group",
    { name: "Message for #12", exact: true },
  );

  await expect(left).toContainText("Reads well, ada");
  await expect(messageBox(opened)).toHaveValue("");

  await sendTo(page, opened, "Reviewer");
  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(JSON.stringify(reviewer.sent())).toContain("Why uppercase?");
  expect(JSON.stringify(reviewer.sent())).not.toContain("Reads well");

  await openEmptyReview(page);
  await expect(left).toContainText("Reads well, ada");
});

test("a message that 2.0 kept is for an agent, on someone else's pull request too, where Enter asks which agent it goes to rather than post it", async ({
  agents,
  app,
  page,
  repository,
  workspace,
}) => {
  commitTwice(repository);

  const setMetadata = await metadataSetter(page, workspace);
  const pull = await onPull(page);

  await agents.start("Reviewer");
  await app.showWorkspace();
  await setMetadata({
    [reviewKey]: {
      review: {
        comments: [{ path: "a.txt", side: "new", line: 3, id: 2, body: "Why uppercase?" }],
        message: "Please fix these.",
      },
      taken: [],
    },
  });
  await app.openPanel();

  const opened = await openReview(page, 1);

  await expect(messageBox(opened)).toHaveValue("Please fix these.");
  await expect(opened.getByText("To an agent", { exact: true })).toBeVisible();
  await messageBox(opened).press("Enter");
  await expect(agentMenu(page)).toBeVisible();
  await expect(postQuestion(opened)).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);
});
