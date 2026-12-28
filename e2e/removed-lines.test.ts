import { expect, test } from "./fixtures";
import { button } from "./panel";
import { changeA, review } from "./review";
import { answerGitHub, onSide, reply, showPull, threadBy, threadOf, threadRow } from "./threads";

test("a thread on a line that's been removed says so where it's named by it: in its row, and with a sign in the review", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("old", 2) }]);
  await app.openPanel();
  await showPull(page);

  await expect(threadRow(page, "grace").getByText("a.txt:2 (removed)")).toBeVisible();

  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeVisible();
  await reply(page, "grace", "It's gone");
  await button(page, "Review (1)").click();

  await expect(review(page).getByText("−2", { exact: true })).toBeVisible();
});
