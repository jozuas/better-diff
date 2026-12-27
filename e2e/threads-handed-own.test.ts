import type { Locator } from "@playwright/test";

import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { button } from "./panel";
import { agentItem, changeA } from "./review";
import { answerGitHub, buttonIn, pullIn, showPull, threadBy, threadOf, threadRow } from "./threads";

test("on the viewer's own pull request, a thread they've answered still says what the agent did, and isn't among those sent together", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const thanks = threadComment({ id: "c9", author: "ada", body: "Thanks" });

  function answeredBy(author: string) {
    return threadBy(author, { comments: [...threadBy(author).comments, thanks] });
  }

  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await agents.start("Reviewer");
  await send(page, "grace", "Reviewer");
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });

  github.threads = [answeredBy("grace"), threadBy("linus")];
  await page.reload();
  await showPull(page);

  await expect(threadOf(page, "grace")).toContainText("Thanks");
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished");
  await expect(buttonIn(pullIn(page), "Send 1 to agent")).toBeVisible();

  github.threads = [answeredBy("grace"), answeredBy("linus")];
  await page.reload();
  await expect(threadRow(page, "linus")).toContainText("Thanks");

  await expect(pullIn(page).getByRole("button", { name: /^Send (?:\d|all)/u })).toHaveCount(0);
});

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: {
    defaultView: { getComputedStyle: (element: Styled) => { backgroundColor: string } };
  };
}

// What the button's label is on, which the button's look fills or not.
function faceOf(shown: Locator, label: string): Locator {
  return shown.getByText(label, { exact: true }).locator("..");
}

test("the button over the threads looks like what to do next only on the viewer's own pull request, and not once it sends them again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  function sending(label: string): Locator {
    return faceOf(buttonIn(pullIn(page), label), label);
  }

  github.read = { isOwn: false };
  await openA(page, app);
  await agents.start("Reviewer");
  await showPull(page);

  // As the button that opens the review is.
  const filled = await faceOf(button(page, "Review"), "Review").evaluate(
    (element: Styled) =>
      element.ownerDocument.defaultView.getComputedStyle(element).backgroundColor,
  );

  await expect(sending("Send 2 to agent")).toBeVisible();
  await expect(sending("Send 2 to agent")).not.toHaveCSS("background-color", filled);

  github.read = { isOwn: true };
  await page.reload();

  await expect(sending("Send 2 to agent")).toHaveCSS("background-color", filled);

  await buttonIn(pullIn(page), "Send 2 to agent").click();
  await agentItem(page, "Reviewer").click();

  await expect(sending("Send all again")).toBeVisible();
  await expect(sending("Send all again")).not.toHaveCSS("background-color", filled);
});
