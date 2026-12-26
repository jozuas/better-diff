import { commitTwice } from "./commits";
import { expect, test, withoutOtherAgents } from "./fixtures";
import { onPull, openMenu, pullItem } from "./posting";
import { agentMenu, comment, openReview } from "./review";

withoutOtherAgents();

test("with no agent to send it to, the review can still be posted, from a menu that starts on Comment, which posts nothing until it's confirmed", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await openMenu(page, await openReview(page, 1));

  await expect(agentMenu(page).getByRole("menuitem")).toHaveCount(3);
  await expect(pullItem(page, "Comment")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(pullItem(page, "Confirm: post 1 comment as ada?")).toBeFocused();
  expect(pull.posts).toStrictEqual([]);
  await page.keyboard.press("Enter");

  await expect(
    page.getByText("Posted 1 comment to pull request #12.", { exact: true }),
  ).toBeVisible();
  expect(pull.posts).toHaveLength(1);
});
