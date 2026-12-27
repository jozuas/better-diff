import type { CommentPlace } from "../shared/posting";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { box, button, line } from "./panel";
import { onPull } from "./posting";
import { changeA, comment, editor, pending, startComment } from "./review";

const why = "Push its line to post it";

// Where comments go: the last of the lines hasn't been pushed.
function placeOf({ path, line: number }: { path: string; line: number }): CommentPlace {
  return number === 5
    ? { kind: "not", why: "unpushed" }
    : { kind: "postable", place: { path, line: number, side: "RIGHT" }, isWhole: true };
}

test("a comment that can't be posted says why as it's written, and under what it says once it's saved, and one that can doesn't", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { placeOf });

  await app.openPanel();
  await expect(line(page, "BRAVO")).toBeVisible();
  await startComment(page, "delta");

  const said = page.getByText(why, { exact: true });

  await expect(said).toBeVisible();

  const height = await box(editor(page));
  const { places } = pull.asked();

  await editor(page).pressSequentially("Not needed, is it?");

  await expect(said).toBeVisible();
  expect(await box(editor(page))).toStrictEqual(height);
  expect(pull.asked().places).toBe(places);

  await button(page, "Save review comment").click();
  await expect(pending(page, "Not needed, is it?")).toContainText(why);

  await startComment(page, "BRAVO");
  await expect(editor(page)).toBeFocused();
  await expect.poll(() => pull.asked().places).toBeGreaterThan(places);
  await expect(said).toHaveCount(1);
  await editor(page).fill("Too loud");
  await button(page, "Save review comment").click();

  await expect(pending(page, "Too loud")).toBeVisible();
  await expect(pending(page, "Too loud")).not.toContainText(why);
});

test("a comment on a branch without a pull request says nothing of posting it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await comment(page, "delta", "Not needed");

  await expect(pending(page, "Not needed")).toHaveText(/^Pending\s*Not needed$/u);
});
