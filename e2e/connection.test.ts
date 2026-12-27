import { commitTwice } from "./commits";
import { connectionOf } from "./connection";
import { expect, test } from "./fixtures";
import { notice, onPull, postButton } from "./posting";
import { comment, openReview } from "./review";

test("what couldn't be read while Paseo wasn't connected to the host is read again as soon as it is, as where the comments go on the pull request", async ({
  app,
  page,
  repository,
}) => {
  const unplaced =
    "Couldn't find where the comments go on pull request #12, so nothing can be posted.";

  commitTwice(repository);

  const connection = await connectionOf(page);
  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await expect.poll(() => pull.asked().places).toBeGreaterThan(0);

  await connection.cut();
  await comment(page, "delta", "And this?");

  const opened = await openReview(page, 2);

  await expect(notice(opened, unplaced)).toBeVisible();

  connection.restore();

  await expect(notice(opened, unplaced)).toHaveCount(0, { timeout: 20_000 });
  await expect(postButton(opened)).toBeEnabled();
});
