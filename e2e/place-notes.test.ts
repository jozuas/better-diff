import type { CommentPlace } from "../shared/posting";
import { threadsRead } from "../test/pull-threads";
import { deleteFile, writeFile } from "../test/repository";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { box, button, line, openFile } from "./panel";
import { onPull } from "./posting";
import { changeA, comment, editor, openReview, pending, startComment } from "./review";
import { buttonIn } from "./threads";

const why = "Push its line to post it";
const goes = "Posted with your review";
const gone = "No longer in its diffs";

// Where comments go: the last of the lines hasn't been pushed.
function placeOf({ path, line: number }: { path: string; line: number }): CommentPlace {
  return number === 5
    ? { kind: "not", why: "unpushed" }
    : { kind: "postable", place: { path, line: number, side: "RIGHT" }, isWhole: true };
}

test("a comment that can't be posted says why as it's written, and under what it says once it's saved, and in the review, to a screen reader too, and one that can doesn't", async ({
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

  const opened = await openReview(page, 2);

  await expect(pending(opened, "Not needed, is it?")).toHaveAccessibleDescription(
    `On line 5 of a.txt: “Not needed, is it?”. ${why}`,
  );
});

test("the box of an edit says where the comment goes while its line is in the diffs, and in the review, that it's no longer in them once its file's gone", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\ntwo\n");

  const pull = await onPull(page, { branch: "main" });

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "two", "Why two?");
  await buttonIn(pending(page, "Why two?"), "Edit review comment").click();

  await expect(editor(page)).toBeFocused();
  await expect(page.getByText(goes, { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  pull.change({ placeOf: () => ({ kind: "not", why: "gone" }) });
  deleteFile(repository, "b.txt");
  await expect(line(page, "BRAVO")).toBeVisible();

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Why two?")).toContainText(gone);
  await buttonIn(pending(opened, "Why two?"), "Edit review comment").click();

  await expect(editor(opened)).toBeFocused();
  await expect(opened.getByText(gone, { exact: true })).toBeVisible();
  await expect(page.getByText(goes, { exact: true })).toHaveCount(0);
});

test("on the viewer's own pull request, a comment on a line that isn't pushed says that it goes to an agent before it says that posting it takes a push, in its box, once it's saved, and in the review", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page, { read: threadsRead({ threads: [], isOwn: true }), placeOf });

  await app.openPanel();
  await expect(line(page, "BRAVO")).toBeVisible();
  await startComment(page, "BRAVO");
  await expect(page.getByText("Goes to an agent with your review", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await startComment(page, "delta");

  const said = page.getByText("Goes to an agent with your review. To post it, push its line", {
    exact: true,
  });

  await expect(said).toBeVisible();

  await editor(page).fill("Not needed, is it?");
  await button(page, "Save review comment").click();
  await openReview(page, 1);

  await expect(said).toHaveCount(2);
  await expect(page.getByText(why, { exact: true })).toHaveCount(0);
});

test("on the viewer's own pull request, a comment keeps saying that it goes to an agent once its line is pushed", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: threadsRead({ threads: [], isOwn: true }), placeOf });

  await app.openPanel();
  await comment(page, "delta", "Not needed");
  await expect(pending(page, "Not needed")).toContainText("To post it, push its line");
  pull.change({
    placeOf: () => ({
      kind: "postable",
      place: { path: "a.txt", line: 5, side: "RIGHT" },
      isWhole: true,
    }),
  });
  await page.reload();
  await expect(pending(page, "Not needed")).toContainText(
    /Not needed\s*Goes to an agent with your review$/u,
  );
});

test("a comment on a branch without a pull request says nothing of posting it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await comment(page, "delta", "Not needed");

  await expect(pending(page, "Not needed")).toHaveText(
    /^On line 5 of a\.txt: “.+”Pending\s*Not needed$/u,
  );
});
